import React, { useState, useEffect, useRef, useMemo } from 'react';
import { formatDateStr, getOriginalCompletionDateStr, getRevisedCompletionDate, getRevisedCompletionDateStr } from './lib/dateUtils';
import { motion, AnimatePresence, animate } from 'motion/react';
import { 
  FolderOpen, 
  UserCheck, 
  UserPlus,
  Settings,
  Trash2,
  User as UserIcon,
  Sun,
  Moon,
  ArrowLeft,
  Printer,
  ShieldCheck,
  ShieldAlert,
  FileText,
  ChevronDown,
  ChevronUp,
  Database,
  Wifi,
  WifiOff,
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Zap,
  Archive,
  Sparkles,
  Clock,
  Lock,
  Laptop,
  MapPin,
  X,
  Save,
  Edit3,
  Unlock
} from 'lucide-react';

import { Project, User, ApprovalRequest, PrivateDraft, WorkflowAuditLogEntry, MonthlyResourceRecord, formatAccounting, ALL_EDITABLE_PAGES, ProjectLifecycleStatus, isProjectClosed, isMasterAdminOnly, isIctUserAdmin, canUnlockLocks, isRecentlyUpdated, formatRelativeTime, ContractorScoringWeights, ConsultantScoringWeights, DEFAULT_CONTRACTOR_SCORING_WEIGHTS, DEFAULT_CONSULTANT_SCORING_WEIGHTS, normalizeContractorScoringWeights, normalizeConsultantScoringWeights, SupervisionConsultantInfo, ThemeSettings, DEFAULT_THEME_SETTINGS, PdfReportConfig, DEFAULT_PDF_REPORT_CONFIG, ETHIOPIAN_REGIONAL_STATES } from './types';
import { createProjectHistoryEntry } from './lib/projectAuditDiff';
import { getProjectDlpInfo } from './lib/dlpUtils';
import { syncProjectQuantitiesAndLinear } from './utils/quantityLinearSync';
import DlpDefectModal from './components/DlpDefectModal';
import DatabaseSavedPopupModal from './components/DatabaseSavedPopupModal';
import { 
  runAutomatedDailyBackupCheck, 
  syncProgressPlanHistoryToPersistentStorage, 
  restoreProgressPlanHistoryFromPersistentStorage 
} from './lib/dailyBackupScheduler';
import {
  hasArchiveExclusionStatus,
  syncProjectReportExclusionFlag,
  syncProjectsReportExclusionFlags
} from './lib/reportExclusionUtils';
import { sortProgressPlanHistoryDescending } from './lib/monthlySync';
import { buildProjectUpdatesFromEfyPlans } from './lib/efyPlanSync';
import { isStrictDirectorateAdmin, isStrictMasterAdmin } from './lib/monthlyEvaluationLocks';
import { syncRowMetricsFromSections } from './lib/rowUtils';

export function hasApprovalCredentials(user: User | null): boolean {
  if (!user) return false;
  return (
    user.role === 'master_admin' ||
    user.role === 'cpm_admin' ||
    user.role === 'admin' ||
    user.role === 'directorate_admin' ||
    user.role === 'pmo_admin' ||
    user.role === 'approver' ||
    user.role === 'era_approver' ||
    user.role === 'consultant_approver' ||
    user.role === 'director_general' ||
    user.role === 'finance_director' ||
    user.role === 'department_head' ||
    user.hasApprovalCredential === true ||
    user.username === 'proj_1781786415663' ||
    Boolean(user.username && user.username.toLowerCase().includes('ersido'))
  );
}

export function canUpdateProjectInfo(user: User | null): boolean {
  if (!user) return true;
  if (isIctUserAdmin(user)) return false;
  const isMaster = user.role === 'admin' || 
                   user.role === 'master_admin' || 
                   user.role === 'cpm_admin' ||
                   user.role === 'directorate_admin' ||
                   user.role === 'pmo_admin' ||
                   user.username === 'proj_1781786415663' ||
                   Boolean(user.username && user.username.toLowerCase().includes('ersido'));
                   
  if (isMaster) return true;

  const allowedRoles = ['era_editor', 'editor', 'consultant_editor', 'contractor_editor', 'approver', 'era_approver', 'pmo_admin', 'directorate_admin'];
  if (allowedRoles.includes(user.role)) return true;
  return true; // Allow all project stakeholders to edit and save project information
}

export function isProjectApprover(user: User | null, projectId: string, project?: Project | null): boolean {
  if (!user || !projectId) return false;

  // Master Admin / CPM Admin / Root superusers have direct credentials for approval across all projects
  if (
    user.role === 'master_admin' ||
    user.role === 'cpm_admin' ||
    user.role === 'admin' ||
    user.username === 'proj_1781786415663' ||
    Boolean(user.username && user.username.toLowerCase().includes('ersido'))
  ) {
    return true;
  }

  // Directorate Admin has direct credentials for approval within their directorate scope (or all if unassigned)
  if (user.role === 'directorate_admin') {
    if (!user.assignedDirectorate) return true;
    if (project) {
      return (project.programDirectorate || 'Southern') === user.assignedDirectorate;
    }
    return true;
  }

  // PMO Admin has direct credentials for approval within their PMO scope (or all if unassigned)
  if (user.role === 'pmo_admin') {
    if (!user.assignedPmo) return true;
    if (project) {
      return (project.pmo || '') === user.assignedPmo;
    }
    return true;
  }

  // Approver role or user with hasApprovalCredential === true
  if (user.role === 'approver' || user.role === 'era_approver' || user.role === 'consultant_approver' || user.hasApprovalCredential === true) {
    if (user.accessibleProjects && Array.isArray(user.accessibleProjects) && user.accessibleProjects.length > 0) {
      return user.accessibleProjects.includes(projectId);
    }
    return true;
  }

  return false;
}

export function isKpiAuthorizedRole(user: User | null): boolean {
  if (!user) return false;
  const roleStr = String(user.role || '').toLowerCase();
  const usernameStr = String(user.username || '').toLowerCase();

  const isMasterAdmin = Boolean(
    user.role === 'master_admin' || 
    user.role === 'admin' ||
    roleStr === 'master admin' ||
    roleStr === 'master_admin' ||
    roleStr === 'admin' ||
    user.username === 'proj_1781786415663' ||
    usernameStr.includes('ersido')
  );

  const isCpmAdmin = Boolean(
    user.role === 'cpm_admin' ||
    roleStr === 'cpm_admin' ||
    roleStr === 'cpm admin'
  );

  const isDirectorateAdmin = Boolean(
    user.role === 'directorate_admin' ||
    roleStr === 'directorate_admin' ||
    roleStr === 'directorate admin'
  );

  const isPmoAdmin = Boolean(
    user.role === 'pmo_admin' ||
    roleStr === 'pmo_admin' ||
    roleStr === 'pmo admin'
  );

  const isEraApprover = Boolean(
    user.role === 'era_approver' ||
    user.role === 'approver' ||
    roleStr === 'era_approver' ||
    roleStr === 'era approver' ||
    roleStr === 'approver'
  );

  const isEraEditor = Boolean(
    user.role === 'era_editor' ||
    roleStr === 'era_editor' ||
    roleStr === 'era editor'
  );

  return Boolean(
    isMasterAdmin ||
    isIctUserAdmin(user) ||
    isCpmAdmin ||
    isDirectorateAdmin ||
    isPmoAdmin ||
    isEraApprover ||
    isEraEditor
  );
}

export function canUserViewPage(user: User | null, pageId: string): boolean {
  if (!user) return false;

  // Strict RBAC: KPI page only for ERA approver, ERA editor, PMO admin, Directorate admin, CPM admin, and Master Admin
  if (pageId === 'kpiEditor') {
    return isKpiAuthorizedRole(user);
  }

  const roleStr = String(user.role || '').toLowerCase();
  const usernameStr = String(user.username || '').toLowerCase();

  const isAdmin = 
    user.role === 'master_admin' || 
    user.role === 'admin' || 
    user.role === 'cpm_admin' || 
    user.role === 'directorate_admin' || 
    user.role === 'pmo_admin' || 
    roleStr.includes('admin') ||
    user.username === 'proj_1781786415663' ||
    usernameStr.includes('ersido');

  if (isAdmin) {
    return true;
  }

  // Contractor Editor/Approver/Role is restricted to Dashboard, Submittal log, Daily Activities, and Supervision Consultant Section 2 Evaluation
  if (roleStr.includes('contractor')) {
    if (pageId === 'dash' || pageId === 'submittalLog' || pageId === 'dailyActivities' || pageId === 'consultant') {
      return true;
    }
    if (user.assignedPages && Array.isArray(user.assignedPages) && user.assignedPages.length > 0) {
      return user.assignedPages.includes(pageId);
    }
    return false;
  }

  // Consultant Approver, Editor, or Role are NOT allowed to view or access Performance KPIs & RFI SLA Evaluation, history page, setting page, KPIs page, progress comparison page and Issue log page
  if (roleStr.includes('consultant')) {
    if (pageId === 'history' || pageId === 'settings' || pageId === 'kpiEditor' || pageId === 'progressPlanEditor' || pageId === 'issueLog') {
      return false;
    }
  }

  if (pageId === 'history' || pageId === 'settings') {
    return isAdmin;
  }

  if (user.assignedPages && Array.isArray(user.assignedPages) && user.assignedPages.length > 0) {
    if (pageId === 'evm') {
      return user.assignedPages.includes('evm') || user.assignedPages.includes('analysis');
    }
    return user.assignedPages.includes(pageId);
  }
  return true;
}

export function canUserEditPage(user: User | null, pageId: string): boolean {
  if (!user) return false;
  if (isIctUserAdmin(user)) return false;
  const roleStr = String(user.role || '').toLowerCase();
  const usernameStr = String(user.username || '').toLowerCase();

  // Strict RBAC: KPI page editing only for ERA approver, ERA editor, PMO admin, Directorate admin, CPM admin, and Master Admin
  if (pageId === 'kpiEditor') {
    if (roleStr.includes('viewer')) return false;
    return isKpiAuthorizedRole(user);
  }

  const isAdmin = 
    user.role === 'master_admin' || 
    user.role === 'admin' || 
    user.role === 'cpm_admin' || 
    user.role === 'directorate_admin' || 
    user.role === 'pmo_admin' || 
    roleStr.includes('admin') ||
    user.username === 'proj_1781786415663' ||
    usernameStr.includes('ersido');

  if (isAdmin) {
    return true;
  }

  if (roleStr.includes('viewer')) {
    return false;
  }

  // Contractor Editor is allowed to edit Submittal log, Daily Activities, and Contractor Section 2 Consultant Evaluation
  if (roleStr.includes('contractor')) {
    if (pageId === 'submittalLog' || pageId === 'dailyActivities' || pageId === 'consultant') {
      return true;
    }
    if (user.assignedPages && Array.isArray(user.assignedPages) && user.assignedPages.length > 0) {
      return user.assignedPages.includes(pageId);
    }
    return false;
  }

  // Consultant Approver, Editor, or Role are NOT allowed to edit forbidden pages
  if (roleStr.includes('consultant')) {
    if (pageId === 'history' || pageId === 'settings' || pageId === 'kpiEditor' || pageId === 'progressPlanEditor' || pageId === 'issueLog') {
      return false;
    }
  }

  if (pageId === 'history' || pageId === 'settings') {
    return isAdmin;
  }

  if (user.assignedPages && Array.isArray(user.assignedPages) && user.assignedPages.length > 0) {
    if (pageId === 'evm') {
      return user.assignedPages.includes('evm') || user.assignedPages.includes('analysis');
    }
    return user.assignedPages.includes(pageId);
  }
  return true;
}

export function canUserApproveRequest(user: User | null, req: ApprovalRequest, projectsList?: Project[]): boolean {
  if (!user || !req) return false;
  
  // Strict RBAC governance rule: Authors cannot approve their own submission under ANY circumstances
  const reqAuthor = req.author || req.requestedBy;
  if (reqAuthor && reqAuthor.toLowerCase() === user.username.toLowerCase()) {
    return false;
  }

  const isMaster = user.role === 'master_admin' || user.role === 'cpm_admin' || user.role === 'admin' || user.username === 'proj_1781786415663' || Boolean(user.username && user.username.toLowerCase().includes('ersido'));
  if (isMaster) return true;

  const project = projectsList ? projectsList.find(p => p.id === req.projectId) : null;
  return isProjectApprover(user, req.projectId, project);
}

export function getFidicOptions(deliveryMethod: 'DB' | 'DBB' | string) {
  if (deliveryMethod === 'DB') {
    return [
      'FIDIC 1987 Yellow Book (3rd Edition, Reprinted 1992)',
      'FIDIC 2017 Yellow Book (Plant & Design-Build)',
      'FIDIC 1999 Yellow Book (Plant & Design-Build)',
      'FIDIC 2017 Silver Book (EPC/Turnkey)',
      'FIDIC 1999 Silver Book (EPC/Turnkey)',
      'FIDIC Gold Book (Design, Build & Operate)',
      'Other Design-Build Conditions'
    ];
  } else {
    return [
      'FIDIC 1987 Red Book (4th Edition, Reprinted 1992)',
      'FIDIC 2017 Red Book (Construction / DBB)',
      'FIDIC 1999 Red Book (Construction / DBB)',
      'FIDIC Pink Book (MDB Harmonised)',
      'FIDIC 2017 Emerald Book (Underground Works)',
      'ERA Standard Conditions of Contract (DBB)',
      'Other Red Book Conditions'
    ];
  }
}

import LoginPage from './components/LoginPage';
import ProjectsPage from './components/ProjectsPage';
import DashboardView from './components/DashboardView';
import KpiEditorView from './components/KpiEditorView';
import SeriesEditorView from './components/SeriesEditorView';
import WorkProgramView from './components/WorkProgramView';
import MonthlyScurveView from './components/MonthlyScurveView';
import ProgressPlanView from './components/ProgressPlanView';
import LinearDiagramView from './components/LinearDiagramView';
import RowStatusView from './components/RowStatusView';
import QuantityEditorView from './components/QuantityEditorView';
import BondsGuaranteeView from './components/BondsGuaranteeView';
import VariationAndClaimView from './components/VariationAndClaimView';
import ComprehensiveAnalysisView from './components/ComprehensiveAnalysisView';
import EvmView from './components/EvmView';
import DocumentationView from './components/DocumentationView';
import SupervisionConsultantView from './components/SupervisionConsultantView';
import SubmittalLogView from './components/SubmittalLogView';
import DailyActivitiesView from './components/DailyActivitiesView';
import HistoryView from './components/HistoryView';
import SettingsView from './components/SettingsView';
import WorkspaceView from './components/WorkspaceView';
import ResourceMobilizationView from './components/ResourceMobilizationView';
import ProjectRisksView from './components/ProjectRisksView';
import IssueLogView from './components/IssueLogView';
import DraftPlayground from './components/DraftPlayground';
import ThreeDAnimatedBackground from './components/ThreeDAnimatedBackground';
import AiAssistantChat from './components/AiAssistantChat';
import UserGuideManualModal from './components/UserGuideManualModal';
import ThemeCustomizerModal from './components/ThemeCustomizerModal';
import { UserProfileModal } from './components/UserProfileModal';
import { PageNavigationTabsBar } from './components/PageNavigationTabsBar';
import { 
  getCurrentDeviceId, 
  ensureUserSignInRecords, 
  removeOtherDeviceRecords, 
  removeSpecificDeviceRecord 
} from './lib/deviceSession';
import DeleteProjectModal from './components/DeleteProjectModal';
import ApprovalWorkflowManager from './components/ApprovalWorkflowManager';
import eraLogo from './assets/logo.png';

import {
  defaultProjectTemplate,
  blankProjectTemplate,
  RISK_EVALUATION_WEIGHTS_STORAGE_KEY,
  getStandardRiskEvaluationWeights,
  setStandardRiskEvaluationWeights
} from './data/defaultProject';
import { 
  safeSyncProject, 
  safeDeleteProject, 
  safeFetchProjects, 
  safeFetchDeletedProjectIds,
  safeSyncUsers, 
  safeSaveSingleUser, 
  safeDeleteUser, 
  safeFetchUsers, 
  safeFetchUserByUsername,
  safeSyncApprovals, 
  safeFetchApprovals, 
  safeSyncConfig, 
  safeFetchConfig,
  safeSyncRiskEvaluationWeights,
  reactivateSync, 
  isSyncSuspended, 
  handleFsError, 
  normalizeProject,
  safeFetchSyncLogs,
  getLocalSyncLogs,
  clearSyncLogs
} from './lib/apiSync';
import { safeSetItem, safeSetSmallItem, idbGetItem, TAB_INSTANCE_ID } from './lib/storage';
import { updateMonthlyWithProgress, getLiveActualValue, resolveCurrentMonthKey, ensureLiveRowForActual } from './lib/monthlySync';
import { collection, onSnapshot, doc, query, limit } from 'firebase/firestore';
import { db } from './lib/firebase';

function AnimatedCounter({ value, prefix = "" }: { value: number; prefix?: string }) {
  const [displayValue, setDisplayValue] = useState(value);
  const previousValueRef = useRef<number>(value);

  useEffect(() => {
    const from = previousValueRef.current;
    const to = value;
    const controls = animate(from, to, {
      duration: 0.8,
      ease: "easeOut",
      onUpdate(latest) {
        setDisplayValue(latest);
      },
    });
    previousValueRef.current = to;
    return () => controls.stop();
  }, [value]);

  return (
    <>
      {prefix}
      {displayValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
    </>
  );
}

export function getIntegratedProjectWithDrafts(
  baseProject: Project | null,
  drafts: PrivateDraft[],
  currentUser: User | null
): Project | null {
  if (!baseProject || !currentUser) return baseProject;
  const isEditor = currentUser.role === 'editor' || 
                   currentUser.role === 'era_editor' || 
                   currentUser.role === 'consultant_editor' || 
                   currentUser.role === 'contractor_editor';
  if (!isEditor) return baseProject;

  // Find all active drafts for this project by this author (both active editing drafts and submitted drafts waiting for approver)
  const authorDrafts = drafts.filter(d => 
    d.projectId === baseProject.id && 
    d.author === currentUser.username
  );

  if (authorDrafts.length === 0) return baseProject;

  const now = Date.now();
  // Valid drafts to merge:
  // 1. Submitted drafts waiting for approval (wait indefinitely until approved or rejected)
  // 2. Active unsubmitted drafts updated within the 10-minute isolated session window
  const validDrafts = authorDrafts.filter(d => {
    if (d.status === 'submitted') {
      return true; // Wait indefinitely on waiting list until approver approves or rejects
    }
    if (d.status === 'draft' || d.status === 'changes_requested') {
      const elapsedMs = now - new Date(d.updatedAt).getTime();
      return elapsedMs < 10 * 60 * 1000; // 10 minutes
    }
    return false;
  });

  if (validDrafts.length === 0) return baseProject;

  // Sort them by updatedAt ascending so that more recent changes overwrite older ones
  const sortedDrafts = [...validDrafts].sort((a, b) => 
    new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()
  );

  // Merge snapshotData into baseProject
  let merged = { ...baseProject };
  sortedDrafts.forEach(d => {
    if (d.snapshotData) {
      merged = {
        ...merged,
        ...d.snapshotData,
        ...(d.snapshotData.dailySiteLogs ? {
          dailySiteLogs: {
            ...(merged.dailySiteLogs || {}),
            ...d.snapshotData.dailySiteLogs
          }
        } : {})
      };
    }
  });

  return merged;
}

export default function App() {
  // Navigation states
  const [currentPage, setCurrentPage] = useState<'login' | 'projects' | 'dashboard'>(() => {
    const savedUser = localStorage.getItem('era_current_user');
    if (!savedUser) return 'login';
    const savedPage = localStorage.getItem('era_current_page');
    if (savedPage === 'dashboard') {
      const savedProjId = localStorage.getItem('era_current_project_id');
      if (savedProjId) return 'dashboard';
      return 'projects';
    }
    return (savedPage as any) || 'projects';
  });
  const [logoError, _setLogoError] = useState(false);
  const [currentUser, setCurrentUser] = useState<string | null>(() => {
    return localStorage.getItem('era_current_user') || null;
  });
  const [currentUserObj, setCurrentUserObj] = useState<User | null>(() => {
    try {
      const stored = localStorage.getItem('era_current_user_obj');
      if (!stored) return null;
      const parsed = JSON.parse(stored);
      return ensureUserSignInRecords(parsed);
    } catch {
      return null;
    }
  });
  
  // Dashboard tab
  const [activeTab, setActiveTab] = useState(() => {
    return localStorage.getItem('era_active_tab') || 'dash';
  });

  const tabContentScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tabContentScrollRef.current) {
      tabContentScrollRef.current.scrollTo({ top: 0 });
    }
  }, [activeTab]);
  
  // Custom Workspace particles values
  const [darkMode, setDarkMode] = useState(false);
  const [vantaColor, setVantaColor] = useState('#3b82f6');
  const [vantaBgColor, setVantaBgColor] = useState('#f8fafc');
  const [vantaPoints, setVantaPoints] = useState(14);
  const [customBgColor, setCustomBgColor] = useState(() => localStorage.getItem('era_custom_bg') || '');
  const [customTxtColor, setCustomTxtColor] = useState(() => localStorage.getItem('era_custom_txt') || '');
  const [customWordColor, setCustomWordColor] = useState(() => localStorage.getItem('era_custom_word') || '');
  const [customTxtBgColor, setCustomTxtBgColor] = useState(() => localStorage.getItem('era_custom_txt_bg') || '');
  const [customChartTooltipBgColor, setCustomChartTooltipBgColor] = useState(() => localStorage.getItem('era_custom_chart_tooltip_bg') || '');
  
  // Theme Settings & Customizer State
  const [themeSettings, setThemeSettings] = useState<ThemeSettings>(() => {
    try {
      const saved = localStorage.getItem('era_theme_settings');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error('Error loading era_theme_settings:', e);
    }
    return DEFAULT_THEME_SETTINGS;
  });
  const [isThemeCustomizerOpen, setIsThemeCustomizerOpen] = useState(false);

  // Custom TCPI Alert Threshold (configured in Settings, enforced on EVM page)
  const [tcpiAlertThreshold, setTcpiAlertThreshold] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('era_tcpi_alert_threshold');
      if (saved) {
        const parsed = Number(saved);
        if (!isNaN(parsed) && parsed >= 0.5 && parsed <= 3.0) return parsed;
      }
    } catch {}
    return 1.05;
  });

  const handleUpdateTheme = (newSettings: ThemeSettings) => {
    setThemeSettings(newSettings);
    safeSetSmallItem('era_theme_settings', JSON.stringify(newSettings));
    if (newSettings.preset === 'deep-dark' || newSettings.preset === 'midnight-blue' || newSettings.preset === 'cyber-blueprint') {
      setDarkMode(true);
      document.documentElement.classList.add('dark');
      safeSetSmallItem('era_dark_mode', 'true');
    } else if (newSettings.preset === 'light-slate' || newSettings.preset === 'sepia-warmth') {
      setDarkMode(false);
      document.documentElement.classList.remove('dark');
      safeSetSmallItem('era_dark_mode', 'false');
    }
  };

  const handleResetTheme = () => {
    handleUpdateTheme(DEFAULT_THEME_SETTINGS);
  };

  useEffect(() => {
    if (themeSettings.preset === 'deep-dark' || themeSettings.preset === 'midnight-blue' || themeSettings.preset === 'cyber-blueprint') {
      setDarkMode(true);
      document.documentElement.classList.add('dark');
    } else if (themeSettings.preset === 'light-slate' || themeSettings.preset === 'sepia-warmth') {
      setDarkMode(false);
      document.documentElement.classList.remove('dark');
    }
  }, [themeSettings.preset]);
  
  // Database States
  const [projects, setProjects] = useState<Project[]>([]);

  // Automated utility watcher: identifies projects with 'Completed and Closed', 'Terminated and Closed',
  // or 'Archived' status and automatically sets excludeFromReports: true in the project state.
  useEffect(() => {
    const needsSync = projects.some(p => {
      const shouldExclude = hasArchiveExclusionStatus(p.status);
      return shouldExclude ? p.excludeFromReports !== true : p.excludeFromReports === undefined;
    });
    if (!needsSync) return;
    const synced = syncProjectsReportExclusionFlags(projects);
    setProjects(synced);
    safeSetItem('era_proj_v28', JSON.stringify(synced));
  }, [projects]);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(() => {
    return localStorage.getItem('era_current_project_id') || null;
  });
  const [currentProject, setCurrentProject] = useState<Project | null>(() => {
    try {
      const storedId = localStorage.getItem('era_current_project_id');
      if (storedId) {
        const storedProjects = localStorage.getItem('era_proj_v28');
        if (storedProjects) {
          const parsed = JSON.parse(storedProjects);
          const found = parsed.find((p: any) => p.id === storedId);
          if (found) {
            if (!found.progressPlanHistory || found.progressPlanHistory.length === 0) {
              const b = localStorage.getItem(`era_hist_backup_${found.id}`);
              if (b) {
                const parsedB = JSON.parse(b);
                if (Array.isArray(parsedB) && parsedB.length > 0) {
                  found.progressPlanHistory = sortProgressPlanHistoryDescending(parsedB);
                }
              }
            } else {
              found.progressPlanHistory = sortProgressPlanHistoryDescending(found.progressPlanHistory);
            }
            return found;
          }
        }
      }
    } catch {}
    return null;
  });
  const currentProjectRef = useRef<Project | null>(currentProject);
  useEffect(() => {
    currentProjectRef.current = currentProject;
  }, [currentProject]);

  // User Guide Modal state
  const [isUserGuideOpen, setIsUserGuideOpen] = useState(false);
  const [projectsPageStatusFilter, setProjectsPageStatusFilter] = useState<string>('All');

  // PDF Report Configuration state
  const [pdfReportConfig, setPdfReportConfig] = useState<PdfReportConfig>(() => {
    try {
      const saved = localStorage.getItem('era_pdf_report_config');
      if (saved) return { ...DEFAULT_PDF_REPORT_CONFIG, ...JSON.parse(saved) };
    } catch (e) {
      console.error('Failed to parse era_pdf_report_config in App', e);
    }
    return DEFAULT_PDF_REPORT_CONFIG;
  });

  // Sync page view, active tab, and project ID state to local storage to persist on refresh
  useEffect(() => {
    safeSetSmallItem('era_current_page', currentPage);
  }, [currentPage]);

  useEffect(() => {
    safeSetSmallItem('era_active_tab', activeTab);
  }, [activeTab]);

  useEffect(() => {
    if (currentProjectId) {
      safeSetSmallItem('era_current_project_id', currentProjectId);
    } else {
      try { localStorage.removeItem('era_current_project_id'); } catch {}
    }
  }, [currentProjectId]);

  // Automated Recovery: If currentProject progressPlanHistory is missing/empty (e.g., localStorage was cleared),
  // immediately recover from 3-tier persistent storage (IndexedDB, Server disk backup, or Firestore)
  useEffect(() => {
    if (currentProject?.id && (!currentProject.progressPlanHistory || currentProject.progressPlanHistory.length === 0)) {
      restoreProgressPlanHistoryFromPersistentStorage(currentProject.id).then(recovered => {
        if (recovered && recovered.length > 0) {
          setCurrentProject(prev => prev && prev.id === currentProject.id ? { ...prev, progressPlanHistory: recovered } : prev);
          setProjects(prevProjects => prevProjects.map(p => p.id === currentProject.id ? { ...p, progressPlanHistory: recovered } : p));
        }
      });
    }
  }, [currentProject?.id]);

  // Enforce project access restriction
  useEffect(() => {
    if (!currentUserObj || !currentProject) return;
    const isMasterAdmin = currentUserObj.role === 'admin' || currentUserObj.role === 'master_admin' || currentUserObj.role === 'ict_user_admin' || currentUserObj.role === 'cpm_admin' || currentUserObj.username === 'proj_1781786415663';
    if (!isMasterAdmin) {
      let isAllowed = true;
      if (currentUserObj.role === 'directorate_admin') {
        isAllowed = (currentProject.programDirectorate || 'Southern') === currentUserObj.assignedDirectorate;
      } else if (currentUserObj.role === 'pmo_admin') {
        isAllowed = (currentProject.pmo || '') === currentUserObj.assignedPmo;
      } else if (currentUserObj.accessibleProjects && Array.isArray(currentUserObj.accessibleProjects) && currentUserObj.accessibleProjects.length > 0) {
        isAllowed = currentUserObj.accessibleProjects.includes(currentProject.id);
      }
      if (!isAllowed) {
        setCurrentProject(null);
        setCurrentProjectId(null);
        setCurrentPage('projects');
      }
    }
  }, [currentUserObj?.username, currentUserObj?.role, currentUserObj?.assignedDirectorate, currentUserObj?.assignedPmo, currentUserObj?.accessibleProjects?.join(','), currentProject?.id, currentProject?.programDirectorate, currentProject?.pmo]);

  // Enforce page viewing scope: auto-switch to first assigned page if activeTab is unassigned
  useEffect(() => {
    if (!currentUserObj) return;
    const isMaster = currentUserObj.role === 'admin' || currentUserObj.role === 'master_admin' || currentUserObj.role === 'ict_user_admin' || currentUserObj.role === 'cpm_admin' || currentUserObj.username === 'proj_1781786415663';
    if (!isMaster && currentUserObj.assignedPages && Array.isArray(currentUserObj.assignedPages) && currentUserObj.assignedPages.length > 0) {
      if (!currentUserObj.assignedPages.includes(activeTab)) {
        setActiveTab(currentUserObj.assignedPages[0]);
      }
    }
  }, [currentUserObj?.username, currentUserObj?.role, activeTab, currentUserObj?.assignedPages?.join(',')]);
  
  // Project Name & Dossier Edit States
  const [isEditingProjectName, setIsEditingProjectName] = useState(false);
  const [editProjectName, setEditProjectName] = useState('');

  const [isDossierExpanded, setIsDossierExpanded] = useState(false);
  const [isEditingDossier, setIsEditingDossier] = useState(false);
  const [editClient, setEditClient] = useState('');
  const [editConsultant, setEditConsultant] = useState('');
  const [editContractor, setEditContractor] = useState('');
  const [costDisplayMode, setCostDisplayMode] = useState<'birr' | 'million'>('birr');
  const [editSignDate, setEditSignDate] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editOrigDays, setEditOrigDays] = useState(0);
  const [editEotDays, setEditEotDays] = useState(0);
  const [editInterimEotDays, setEditInterimEotDays] = useState(0);
  const [editDlpDays, setEditDlpDays] = useState(365);
  const [editDlpStartDate, setEditDlpStartDate] = useState('');
  const [isDlpDefectModalOpenDossier, setIsDlpDefectModalOpenDossier] = useState(false);
  const [dlpModalInitialTabDossier, setDlpModalInitialTabDossier] = useState<'list' | 'add' | 'edit' | 'settings'>('list');
  const [dbSavedPopup, setDbSavedPopup] = useState<{
    isOpen: boolean;
    title?: string;
    message?: string;
    details?: string;
    timestamp?: string;
  }>({
    isOpen: false
  });

  const triggerDbSavedPopup = (options?: { title?: string; message?: string; details?: string }) => {
    setDbSavedPopup({
      isOpen: true,
      title: options?.title || 'Saved on Database',
      message: options?.message || 'Data has been successfully saved on the database.',
      details: options?.details,
      timestamp: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    });
  };
  const [editOrigAmount, setEditOrigAmount] = useState(0);
  const [editProvisionalSum, setEditProvisionalSum] = useState(0);
  const [editVariation, setEditVariation] = useState(0);
  const [editVariationStr, setEditVariationStr] = useState('');
  const [editEnableUsdPayments, setEditEnableUsdPayments] = useState(false);
  const [editLengthKm, setEditLengthKm] = useState(0);
  const [editClassification, setEditClassification] = useState('');
  const [editContractType, setEditContractType] = useState<string>('DBB');
  const [isCustomContractType, setIsCustomContractType] = useState<boolean>(false);
  const [customContractTypeInput, setCustomContractTypeInput] = useState<string>('');
  const [editProgramDirectorate, setEditProgramDirectorate] = useState('');
  const [editPmo, setEditPmo] = useState('');
  const [editRegionalState, setEditRegionalState] = useState<string[]>(['Sidama']);
  const [editRegionalStateLengths, setEditRegionalStateLengths] = useState<Record<string, number>>({});
  const [editFidicContractType, setEditFidicContractType] = useState('');

  const [programDirectorates, setProgramDirectorates] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('era_directorates_v1');
      if (stored) return JSON.parse(stored);
    } catch {}
    return ['Southern', 'North', 'East', 'West', 'Central', 'Expressway'];
  });

  const [pmos, setPmos] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('era_pmos_v1');
      if (stored) return JSON.parse(stored);
    } catch {}
    return ['PMO 1', 'PMO 2', 'PMO 3'];
  });

  const [editingPmo, setEditingPmo] = useState<string | null>(null);
  const [editingPmoVal, setEditingPmoVal] = useState('');
  const [editingPd, setEditingPd] = useState<string | null>(null);
  const [editingPdVal, setEditingPdVal] = useState('');

  const resetDossierEditFields = (proj?: Project | null) => {
    if (!proj) return;
    setEditProjectName(proj.name || '');
    setEditClient(proj.client || '');
    setEditConsultant(proj.supervisionConsultant?.firmName || proj.consultant || '');
    setEditContractor(proj.contractor || '');
    setEditSignDate(proj.signDate || '');
    setEditStartDate(proj.startDate || '');
    setEditOrigDays(proj.origDays || 0);
    setEditEotDays(proj.eotDays || 0);
    setEditInterimEotDays(proj.interimEotDays || 0);
    setEditDlpDays(proj.dlpDays !== undefined ? proj.dlpDays : 365);
    setEditDlpStartDate(proj.dlpStartDate || '');
    setEditOrigAmount((proj.origAmount || 0) * 1_000_000);
    setEditProvisionalSum(proj.provisionalSum || 0);
    const vVal = proj.variation || 0;
    setEditVariation(vVal);
    setEditVariationStr(formatAccounting(vVal, ''));
    setEditEnableUsdPayments(
      proj.enableUsdPayments !== undefined
        ? Boolean(proj.enableUsdPayments)
        : Boolean(proj.supervisionConsultant?.enableUsdPayments)
    );
    setEditLengthKm(proj.lengthKm || 0);
    setEditClassification(proj.classification || '');
    const cType = proj.contractType || 'DBB';
    setEditContractType(cType);
    if (['DB', 'DBB', 'EPC', 'BOOT', 'ItemRate'].includes(cType)) {
      setIsCustomContractType(false);
      setCustomContractTypeInput('');
    } else {
      setIsCustomContractType(true);
      setCustomContractTypeInput(cType);
    }
    setEditProgramDirectorate(proj.programDirectorate || 'Southern');
    setEditPmo(proj.pmo || 'PMO 1');
    const regVal = proj.regionalStates || proj.regionalState;
    const regList = Array.isArray(regVal) ? regVal : [regVal || 'Sidama'];
    setEditRegionalState(regList);
    const rawRegLens = proj.regionalStateLengths && typeof proj.regionalStateLengths === 'object' ? proj.regionalStateLengths : {};
    const cleanedRegLens: Record<string, number> = {};
    if (regList.length >= 2) {
      regList.forEach((r) => {
        const val = rawRegLens[r];
        if (val !== undefined && val !== null && !Number.isNaN(Number(val))) {
          cleanedRegLens[r] = Number(val);
        }
      });
    }
    setEditRegionalStateLengths(cleanedRegLens);
    setEditFidicContractType(proj.fidicContractType || '');
  };

  useEffect(() => {
    resetDossierEditFields(currentProject);
  }, [currentProject?.id, currentProject?.lastModifiedAt, currentProject?.consultant, currentProject?.supervisionConsultant?.firmName]);

  useEffect(() => {
    if (!currentProject || isEditingDossier) return;
    const syncedUsd = currentProject.enableUsdPayments !== undefined
      ? Boolean(currentProject.enableUsdPayments)
      : Boolean(currentProject.supervisionConsultant?.enableUsdPayments);
    setEditEnableUsdPayments(syncedUsd);
  }, [currentProject?.id, currentProject?.enableUsdPayments, currentProject?.supervisionConsultant?.enableUsdPayments, isEditingDossier]);

  const initialSampleDrafts: PrivateDraft[] = [
    {
      id: 'draft_demo_submitted_1',
      projectId: '1',
      projectName: 'Modjo - Hawassa Expressway Section 2 (Lot 2: Tikur Wuha - Batu)',
      section: 'Supervision Consultant Evaluation',
      pageId: 'consultant',
      author: 'editor',
      authorFullName: 'Abebe Bikila (Civil Works Specialist)',
      createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
      updatedAt: new Date(Date.now() - 1800000).toISOString(),
      status: 'submitted',
      snapshotData: {
        id: '1',
        name: 'Modjo - Hawassa Expressway Section 2 (Lot 2: Tikur Wuha - Batu)',
        route: 'Modjo - Hawassa Lot 2',
        contractor: 'SBI International Holdings AG',
        consultant: 'LEA Associates South Asia in JV with Metaferia Consulting',
        physicalProgress: 78.4,
        financialProgress: 74.2,
        plannedPhysicalProgress: 82.0,
        revisedCompletionDate: '2026-11-30',
        scheduleStatus: 'Behind',
        status: 'Delayed',
        supervisionConsultant: {
          totalLikertScore: 88.5,
          performanceGrade: 'Satisfactory',
          evaluationNotes: 'Updated Section 2 Likert ratings: highest likert rating gives superior performance value without artificial auto-caps.'
        }
      },
      baselineData: {
        id: '1',
        name: 'Modjo - Hawassa Expressway Section 2 (Lot 2: Tikur Wuha - Batu)',
        route: 'Modjo - Hawassa Lot 2',
        contractor: 'SBI International Holdings AG',
        consultant: 'LEA Associates South Asia in JV with Metaferia Consulting',
        physicalProgress: 72.1,
        financialProgress: 69.5,
        plannedPhysicalProgress: 80.0,
        revisedCompletionDate: '2026-08-31',
        scheduleStatus: 'Behind',
        status: 'Delayed'
      },
      grantedAccessUsernames: ['ersido', 'admin', 'cpm_admin', 'approver'],
      feedbackHistory: [
        {
          id: 'fb_sample_1',
          author: 'Abebe Bikila',
          authorRole: 'editor',
          timestamp: new Date(Date.now() - 1800000).toISOString(),
          type: 'submitted',
          message: 'Submitted draft: Updated Supervision Consultant Likert Assessment scores and Q3 progress data for approver review and live database commit.'
        }
      ]
    }
  ];

  const initialSampleApprovals: ApprovalRequest[] = [
    {
      id: 'draft_demo_submitted_1',
      projectId: '1',
      projectName: 'Modjo - Hawassa Expressway Section 2 (Lot 2: Tikur Wuha - Batu)',
      requestedBy: 'editor',
      requestedAt: new Date(Date.now() - 1800000).toISOString(),
      section: 'Supervision Consultant Evaluation',
      pageId: 'consultant',
      status: 'submitted',
      snapshotData: initialSampleDrafts[0].snapshotData,
      baselineData: initialSampleDrafts[0].baselineData,
      author: 'editor',
      authorFullName: 'Abebe Bikila (Civil Works Specialist)',
      grantedAccessUsernames: ['ersido', 'admin', 'cpm_admin', 'approver'],
      feedbackHistory: initialSampleDrafts[0].feedbackHistory
    }
  ];

  const initialSampleAuditLogs: WorkflowAuditLogEntry[] = [];

  const [pendingApprovals, setPendingApprovals] = useState<ApprovalRequest[]>(() => {
    try {
      const stored = localStorage.getItem('era_appr_v28');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return initialSampleApprovals;
  });

  const [privateDrafts, setPrivateDrafts] = useState<PrivateDraft[]>(() => {
    try {
      const stored = localStorage.getItem('era_private_drafts_v1');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return initialSampleDrafts;
  });

  // Synchronize currentProject when projects array updates in real-time, preserve history and merge active drafts
  useEffect(() => {
    if (!currentProjectId || projects.length === 0) return;
    const base = projects.find(p => p.id === currentProjectId);
    if (!base) return;

    // Automatically merge any active, unsubmitted private drafts that are under 10 minutes old
    const integrated = getIntegratedProjectWithDrafts(base, privateDrafts, currentUserObj) || base;

    setCurrentProject(prev => {
      if (!prev || prev.id !== integrated.id) {
        return integrated;
      }

      const prevTime = prev.lastModifiedAt ? new Date(prev.lastModifiedAt).getTime() : 0;
      const integratedTime = integrated.lastModifiedAt ? new Date(integrated.lastModifiedAt).getTime() : 0;

      // Guarantee zero loss of progressPlanHistory records unless explicitly deleted
      const prevHist = prev.progressPlanHistory || [];
      const newHist = integrated.progressPlanHistory || [];
      let combinedHist = newHist;
      if (prevHist.length > 0 && newHist.length === 0) {
        combinedHist = sortProgressPlanHistoryDescending(prevHist);
      } else if (prevHist.length > 0 && newHist.length > 0) {
        const hMap = new Map<string, any>();
        prevHist.forEach(h => { if (h?.id) hMap.set(h.id, h); });
        newHist.forEach(h => { if (h?.id) hMap.set(h.id, h); });
        combinedHist = sortProgressPlanHistoryDescending(Array.from(hMap.values()));
      } else {
        combinedHist = sortProgressPlanHistoryDescending(newHist);
      }

      const nextProject: Project = {
        ...integrated,
        progressPlanHistory: combinedHist
      };

      if (integratedTime > prevTime || JSON.stringify(prev) !== JSON.stringify(nextProject)) {
        return nextProject;
      }
      return prev;
    });
  }, [projects, currentProjectId, privateDrafts, currentUserObj]);

  const [workflowAuditLogs, setWorkflowAuditLogs] = useState<WorkflowAuditLogEntry[]>(() => {
    try {
      const stored = localStorage.getItem('era_workflow_audit_logs_v1');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (l: WorkflowAuditLogEntry) =>
              l && l.id !== 'log_init_submitted_1' && l.draftId !== 'draft_demo_submitted_1'
          );
        }
      }
    } catch {}
    return initialSampleAuditLogs;
  });
  const [expandedApprovalId, setExpandedApprovalId] = useState<string | null>(null);
  const [approvalViewMode, setApprovalViewMode] = useState<'sideBySide' | 'summary'>('sideBySide');
  
  // Overlays / Modals
  const [showProfile, setShowProfile] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [selectedAdminUser, setSelectedAdminUser] = useState<string | null>(null);
  const [selectedAdminTab, setSelectedAdminTab] = useState<'projects' | 'pages' | 'credentials' | 'activities'>('projects');
  const [showApprovals, setShowApprovals] = useState(false);
  const [showDraftsPlayground, setShowDraftsPlayground] = useState(false);
  const [showProjectApprovalBanner, setShowProjectApprovalBanner] = useState(true);
  const [projectToDeletePending, setProjectToDeletePending] = useState<Project | null>(null);

  // Compute total pending approval requests across all projects for the current user
  const totalUserPendingApprovals = useMemo(() => {
    return pendingApprovals.filter(a =>
      a.status === 'pending' &&
      canUserApproveRequest(currentUserObj, a, projects)
    );
  }, [pendingApprovals, currentUserObj, projects]);

  // Compute pending approval requests specifically scoped to the currently opened project
  const currentProjectPendingApprovals = useMemo(() => {
    if (!currentProject) return [];
    return pendingApprovals.filter(a =>
      a.projectId === currentProject.id &&
      a.status === 'pending' &&
      canUserApproveRequest(currentUserObj, a, projects)
    );
  }, [pendingApprovals, currentProject, currentUserObj, projects]);
  
  // Network simulation peers list
  const [onlinePeers, setOnlinePeers] = useState<string[]>([]);

  // Users list deduplication helper
  const deduplicateUsers = (users: User[]): User[] => {
    const seen = new Set<string>();
    const result: User[] = [];
    for (const u of users) {
      if (!u || !u.username) continue;
      const trimmed = u.username.trim();
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push({
          ...u,
          username: trimmed
        });
      }
    }
    return result;
  };

  // Users list state for reactivity
  const [usersListState, setUsersListState] = useState<User[]>(() => {
    let rawList: User[] = [];
    try {
      const u = localStorage.getItem('era_users_v28');
      if (u) {
        const parsed = JSON.parse(u);
        if (Array.isArray(parsed) && parsed.length > 0) {
          rawList = parsed;
        }
      }
    } catch {}

    if (rawList.length === 0) {
      rawList = [
        { username: 'ersidoabay', password: 'Helikina@#045536', role: 'admin', accessibleProjects: [] },
        { username: 'user', password: 'user123', role: 'editor', accessibleProjects: [] },
        { username: 'viewer', password: 'view123', role: 'viewer', accessibleProjects: [] },
        { username: 'approver', password: '12345', role: 'approver', accessibleProjects: [] },
        { username: 'Ersido Abayneh', password: 'Helikina@#045536', role: 'admin', accessibleProjects: [] },
        { username: 'proj_1781786415663', password: 'password123', role: 'admin', accessibleProjects: [] }
      ];
    }

    if (!rawList.some((x: any) => x?.username?.toLowerCase() === 'proj_1781786415663')) {
      rawList.push({ username: 'proj_1781786415663', password: 'password123', role: 'admin', accessibleProjects: [] });
    }

    // Update or ensure admin / ersidoabay system admin account
    const adminIdx = rawList.findIndex((x: any) => x?.username?.toLowerCase() === 'admin' || x?.username?.toLowerCase() === 'ersidoabay');
    if (adminIdx !== -1) {
      rawList[adminIdx] = { ...rawList[adminIdx], username: 'ersidoabay', password: 'Helikina@#045536', role: 'admin' };
    } else {
      rawList.push({ username: 'ersidoabay', password: 'Helikina@#045536', role: 'admin', accessibleProjects: [] });
    }

    // Update or ensure Ersido Abayneh system admin account
    const ersidoIdx = rawList.findIndex((x: any) => x?.username?.toLowerCase() === 'ersido' || x?.username?.toLowerCase() === 'ersido abayneh');
    if (ersidoIdx !== -1) {
      rawList[ersidoIdx] = { ...rawList[ersidoIdx], username: 'Ersido Abayneh', password: 'Helikina@#045536', role: 'admin' };
    } else {
      rawList.push({ username: 'Ersido Abayneh', password: 'Helikina@#045536', role: 'admin', accessibleProjects: [] });
    }

    const defaultRoleUsers: User[] = [
      { username: 'dept_head', password: 'DeptHead@2026!', role: 'department_head', fullName: 'Eng. Scott Wilson (Civil Works Department Head)', hasApprovalCredential: true, accessibleProjects: [], status: 'Active' },
      { username: 'finance_director', password: 'FinanceDir@2026!', role: 'finance_director', fullName: 'Ato Berhanu Zeleke (Financial Management Director)', hasApprovalCredential: true, accessibleProjects: [], status: 'Active' },
      { username: 'director_general', password: 'DirectorGen@2026!', role: 'director_general', fullName: 'Eng. Habtamu Tegegne (Director General)', hasApprovalCredential: true, accessibleProjects: [], status: 'Active' },
      { username: 'era_approver', password: 'password123', role: 'era_approver', fullName: 'ERA Approver', hasApprovalCredential: true, accessibleProjects: [] },
      { username: 'era_editor', password: 'password123', role: 'era_editor', fullName: 'ERA Editor', accessibleProjects: [] },
      { username: 'consultant_approver', password: 'password123', role: 'consultant_approver', fullName: 'Consultant Approver', hasApprovalCredential: true, accessibleProjects: [] },
      { username: 'consultant_editor', password: 'password123', role: 'consultant_editor', fullName: 'Consultant Editor', accessibleProjects: [] },
      { username: 'contractor_editor', password: 'password123', role: 'contractor_editor', fullName: 'Contractor Editor', accessibleProjects: [], assignedPages: ['submittalLog'] }
    ];

    for (const dru of defaultRoleUsers) {
      const existingIdx = rawList.findIndex((x: any) => x?.username?.toLowerCase() === dru.username.toLowerCase());
      if (existingIdx !== -1) {
        // Ensure credentials and role are up to date
        rawList[existingIdx] = { ...rawList[existingIdx], ...dru };
      } else {
        rawList.push(dru);
      }
    }

    if (!rawList.some((x: any) => x?.username?.toLowerCase() === 'ict_user_admin')) {
      rawList.push({
        username: 'ict_user_admin',
        password: 'IctAdmin@2026!',
        role: 'ict_user_admin',
        fullName: 'ICT user admin',
        hasApprovalCredential: false,
        accessibleProjects: [],
        status: 'Active'
      });
    }

    return deduplicateUsers(rawList);
  });

  // Init users store
  const getUsers = (): User[] => {
    return deduplicateUsers(usersListState);
  };

  const isMasterAdmin = Boolean(
    currentUserObj?.role === 'admin' || 
    currentUserObj?.role === 'master_admin' || 
    currentUserObj?.role === 'ict_user_admin' ||
    currentUserObj?.role === 'cpm_admin' ||
    currentUserObj?.role === 'directorate_admin' ||
    currentUserObj?.role === 'pmo_admin' ||
    currentUserObj?.username === 'proj_1781786415663' ||
    (currentUserObj?.username && currentUserObj.username.toLowerCase().includes('ersido')) ||
    (currentUserObj?.username && currentUserObj.username.toLowerCase().includes('admin'))
  );

  const [pendingUserPopups, setPendingUserPopups] = useState<User[]>([]);
  const dismissedUsernamesRef = useRef<Set<string>>(new Set());
  const globalWsRef = useRef<WebSocket | null>(null);
  const mergeAndApplyUsersRef = useRef<(cloudUsers: User[]) => void>(() => {});
  const projectsRef = useRef<Project[]>(projects);
  const activeProjectIdRef = useRef<string | null>(currentProjectId);
  const currentUserObjRef = useRef<User | null>(currentUserObj);
  const usersListStateRef = useRef<User[]>(usersListState);
  const storageDebounceTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  useEffect(() => {
    activeProjectIdRef.current = currentProjectId;
  }, [currentProjectId]);

  useEffect(() => {
    currentUserObjRef.current = currentUserObj;
  }, [currentUserObj]);

  useEffect(() => {
    usersListStateRef.current = usersListState;
  }, [usersListState]);

  const scheduleDebouncedSetItem = (key: string, getValue: () => string, delayMs = 1500) => {
    const timers = storageDebounceTimersRef.current;
    const prevTimer = timers.get(key);
    if (prevTimer) clearTimeout(prevTimer);
    const nextTimer = setTimeout(() => {
      timers.delete(key);
      try {
        safeSetItem(key, getValue());
      } catch {}
    }, delayMs);
    timers.set(key, nextTimer);
  };

  useEffect(() => {
    return () => {
      storageDebounceTimersRef.current.forEach(t => clearTimeout(t));
      storageDebounceTimersRef.current.clear();
    };
  }, []);

  // Scoring Weights state for Master Admin scoring model configuration
  const [contractorWeights, setContractorWeights] = useState<ContractorScoringWeights>(() => {
    try {
      const saved = localStorage.getItem('era_contractor_scoring_weights');
      if (saved) {
        return normalizeContractorScoringWeights(JSON.parse(saved));
      }
    } catch (e) {
      console.warn('Failed to parse contractor weights', e);
    }
    return normalizeContractorScoringWeights();
  });

  const [consultantWeights, setConsultantWeights] = useState<ConsultantScoringWeights>(() => {
    try {
      const saved = localStorage.getItem('era_consultant_scoring_weights');
      if (saved) {
        return normalizeConsultantScoringWeights(JSON.parse(saved));
      }
    } catch (e) {
      console.warn('Failed to parse consultant weights', e);
    }
    return normalizeConsultantScoringWeights(DEFAULT_CONSULTANT_SCORING_WEIGHTS);
  });

  const [standardRiskWeights, setStandardRiskWeights] = useState<Record<string, number>>(() =>
    getStandardRiskEvaluationWeights()
  );

  const saveUsers = (u: User[]) => {
    const deduped = deduplicateUsers(u);
    const prevMap = new Map<string, User>();
    usersListState.forEach(x => { if (x?.username) prevMap.set(x.username.toLowerCase(), x); });
    const nextMap = new Map<string, User>();
    const changedUsers: User[] = [];
    deduped.forEach(x => {
      if (!x?.username) return;
      const lower = x.username.toLowerCase();
      nextMap.set(lower, x);
      const prev = prevMap.get(lower);
      if (!prev || JSON.stringify(prev) !== JSON.stringify(x)) {
        changedUsers.push(x);
      }
    });
    const removedUsernames: string[] = [];
    prevMap.forEach((_, lower) => {
      if (!nextMap.has(lower)) removedUsernames.push(lower);
    });

    setUsersListState(deduped);
    scheduleDebouncedSetItem('era_users_v28', () => JSON.stringify(deduped), 500);

    if (changedUsers.length === 1 && removedUsernames.length === 0) {
      safeSaveSingleUser(changedUsers[0]).catch(() => {});
    } else if (changedUsers.length > 0) {
      safeSyncUsers(changedUsers).catch(err => {
        console.warn('Failed to sync changed users to cloud:', err);
      });
    }
    if (removedUsernames.length > 0) {
      removedUsernames.forEach(uname => {
        safeDeleteUser(uname).catch(() => {});
      });
    }

    if (globalWsRef.current && globalWsRef.current.readyState === WebSocket.OPEN) {
      try {
        if (changedUsers.length === 1) {
          globalWsRef.current.send(JSON.stringify({ type: 'user_upsert', data: changedUsers[0] }));
        } else if (changedUsers.length > 1 && changedUsers.length <= 20) {
          changedUsers.forEach(cu => {
            globalWsRef.current?.send(JSON.stringify({ type: 'user_upsert', data: cu }));
          });
        }
        removedUsernames.forEach(uname => {
          globalWsRef.current?.send(JSON.stringify({ type: 'user_delete', data: { username: uname } }));
        });
      } catch {}
    }
  };

  // User Access Administration draft state for pending changes
  const [editedUsers, setEditedUsers] = useState<{ [username: string]: User }>({});
  const [visiblePasswords, setVisiblePasswords] = useState<{ [username: string]: boolean }>({});
  const [newPasswordVisible, setNewPasswordVisible] = useState(false);
  const [newUserRole, setNewUserRole] = useState<User['role']>('viewer');

  const validatePassword = (password: string, role: string): string | null => {
    if (role === 'admin') return null;
    if (password.length < 8) {
      return "Password must be at least 8 characters long.";
    }
    if (!/[A-Z]/.test(password)) {
      return "Password must contain at least one capital (uppercase) letter.";
    }
    if (!/[0-9]/.test(password)) {
      return "Password must contain at least one number.";
    }
    return null;
  };

  const hasUserChanges = (username: string): boolean => {
    const draft = editedUsers[username];
    if (!draft) return false;
    const original = usersListState.find(x => x.username.toLowerCase() === username.toLowerCase());
    if (!original) return false;

    if (draft.username !== original.username) return true;
    if (draft.password !== original.password) return true;
    if ((draft.fullName || '') !== (original.fullName || '')) return true;
    if ((draft.email || '') !== (original.email || '')) return true;
    if ((draft.phone || '') !== (original.phone || '')) return true;
    if (!!draft.hasApprovalCredential !== !!original.hasApprovalCredential) return true;

    const draftStatus = draft.status || 'Active';
    const origStatus = original.status || 'Active';
    if (draftStatus !== origStatus) return true;
    if (draft.role !== original.role) return true;

    const draftProj = JSON.stringify([...(draft.accessibleProjects || [])].sort());
    const origProj = JSON.stringify([...(original.accessibleProjects || [])].sort());
    if (draftProj !== origProj) return true;

    const draftPages = JSON.stringify([...(draft.assignedPages || [])].sort());
    const origPages = JSON.stringify([...(original.assignedPages || [])].sort());
    if (draftPages !== origPages) return true;

    if (draft.assignedDirectorate !== original.assignedDirectorate) return true;
    if (draft.assignedPmo !== original.assignedPmo) return true;

    if (draft.isPendingApproval !== original.isPendingApproval) return true;

    return false;
  };

  const playApprovalChime = () => {
    try {
      if (typeof window === 'undefined') return;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx || typeof AudioCtx !== 'function') return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15); // A5
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.5);
    } catch {
      // Audio might be blocked before first user gesture
    }
  };

  const handleApproveUserSetting = (username: string) => {
    handleApproveUserImmediately(username);
  };
  
  const handleRejectUserSetting = (username: string) => {
    const userToReject = usersListState.find(x => x.username.toLowerCase() === username.toLowerCase());
    if (userToReject) handleRejectUserPopup(userToReject);
  };

  const handleApproveUserImmediately = (username: string) => {
    const original = usersListState.find(x => x.username.toLowerCase() === username.toLowerCase());
    if (!original) return;
    
    // Merge any existing edits for this user or create with defaults
    const currentDraft = editedUsers[username] || original;
    
    const isDir = currentUserObj?.role === 'directorate_admin';
    const isPmo = currentUserObj?.role === 'pmo_admin';

    let assignedDir = currentDraft.assignedDirectorate;
    let assignedPmo = currentDraft.assignedPmo;
    if (isPmo) {
      assignedDir = currentUserObj?.assignedDirectorate || 'Southern';
      assignedPmo = currentUserObj?.assignedPmo || 'PMO 1';
    } else if (isDir) {
      assignedDir = currentUserObj?.assignedDirectorate || 'Southern';
    }

    const approvedUserObj: User = {
      ...currentDraft,
      assignedDirectorate: assignedDir,
      assignedPmo: assignedPmo,
      status: 'Active',
      isPendingApproval: false,
      approvedBy: currentUserObj?.username,
      approvedAt: new Date().toISOString()
    };
    
    const list = usersListState.map(x => x.username.toLowerCase() === username.toLowerCase() ? approvedUserObj : x);
    saveUsers(list);
    safeSaveSingleUser(approvedUserObj).catch(() => {});
    dismissedUsernamesRef.current.delete(username.toLowerCase());
    setPendingUserPopups(prev => prev.filter(p => p.username.toLowerCase() !== username.toLowerCase()));
    
    // Clean up editedUsers draft
    setEditedUsers(prev => {
      const next = { ...prev };
      delete next[username];
      return next;
    });
    
    alert(`User "${username}" has been successfully approved, assigned, and activated!`);
  };

  const handleApproveUserPopup = (
    userToApprove: User, 
    assignedRole: string, 
    assignedProjects: string[],
    customDir?: string,
    customPmo?: string
  ) => {
    const allUsers = getUsers();
    let approvedUser: User | null = null;

    const isDir = currentUserObj?.role === 'directorate_admin';
    const isPmo = currentUserObj?.role === 'pmo_admin';

    let assignedDir = customDir || userToApprove.assignedDirectorate || 'Southern';
    let assignedPmo = customPmo || userToApprove.assignedPmo || 'PMO 1';
    if (isPmo) {
      assignedDir = currentUserObj?.assignedDirectorate || 'Southern';
      assignedPmo = currentUserObj?.assignedPmo || 'PMO 1';
    } else if (isDir) {
      assignedDir = currentUserObj?.assignedDirectorate || 'Southern';
    }

    const updatedUsers = allUsers.map(u => {
      if (u.username.toLowerCase() === userToApprove.username.toLowerCase()) {
        approvedUser = {
          ...u,
          status: 'Active' as const,
          isPendingApproval: false,
          role: (assignedRole || u.role || 'editor') as any,
          assignedDirectorate: assignedDir,
          assignedPmo: assignedPmo,
          accessibleProjects: assignedProjects,
          approvedBy: currentUserObj?.username,
          approvedAt: new Date().toISOString()
        };
        return approvedUser;
      }
      return u;
    });

    if (approvedUser) {
      safeSaveSingleUser(approvedUser).catch(() => {});
    }
    saveUsers(updatedUsers);
    dismissedUsernamesRef.current.delete(userToApprove.username.toLowerCase());
    setPendingUserPopups(prev => prev.filter(p => p.username.toLowerCase() !== userToApprove.username.toLowerCase()));
    alert(`User "${userToApprove.username}" (${userToApprove.fullName || 'Registered User'}) has been successfully APPROVED and activated!`);
  };

  const handleRejectUserPopup = (userToReject: User) => {
    if (!confirm(`Are you sure you want to reject and remove the registration request for "${userToReject.username}"?`)) return;

    const allUsers = getUsers();
    const updatedUsers = allUsers.filter(u => u.username.toLowerCase() !== userToReject.username.toLowerCase());

    safeDeleteUser(userToReject.username).catch(() => {});
    saveUsers(updatedUsers);
    dismissedUsernamesRef.current.delete(userToReject.username.toLowerCase());
    setPendingUserPopups(prev => prev.filter(p => p.username.toLowerCase() !== userToReject.username.toLowerCase()));
  };

  const handleConfigureUserPopup = (userToConfig: User) => {
    setSelectedAdminUser(userToConfig.username);
    setShowAdmin(true);
    dismissedUsernamesRef.current.add(userToConfig.username.toLowerCase());
    setPendingUserPopups(prev => prev.filter(p => p.username.toLowerCase() !== userToConfig.username.toLowerCase()));
  };

  const handleDismissUserPopup = (userToDismiss: User) => {
    dismissedUsernamesRef.current.add(userToDismiss.username.toLowerCase());
    setPendingUserPopups(prev => prev.filter(p => p.username.toLowerCase() !== userToDismiss.username.toLowerCase()));
  };

  const updateUserDraft = (username: string, field: keyof User, value: any) => {
    setEditedUsers(prev => {
      const original = usersListState.find(x => x.username === username);
      if (!original) return prev;
      const currentDraft = prev[username] || { ...original };
      return {
        ...prev,
        [username]: {
          ...currentDraft,
          [field]: value
        }
      };
    });
  };

  const saveUserDraft = async (username: string) => {
    const draft = editedUsers[username];
    if (!draft) return;

    if (!draft.username || draft.username.trim() === '') {
      alert('Username cannot be empty.');
      return;
    }

    // Check if new username already exists for another user
    const otherUserExists = usersListState.some(
      x => x.username.toLowerCase() === draft.username.toLowerCase() && x.username !== username
    );
    if (otherUserExists) {
      alert(`The username "${draft.username}" is already taken.`);
      return;
    }

    if (draft.password) {
      const pwError = validatePassword(draft.password, draft.role);
      if (pwError) {
        alert(pwError);
        return;
      }
    }

    const list = [...usersListState];
    const targetIdx = list.findIndex(x => x.username === username);
    if (targetIdx !== -1) {
      const draftStatus = draft.status || 'Active';
      const oldUsername = username;
      const newUsername = draft.username;
      
      list[targetIdx] = { ...draft };
      
      try {
        saveUsers(list);
        setEditedUsers(prev => {
          const next = { ...prev };
          delete next[oldUsername];
          return next;
        });

        alert(`Access configuration saved successfully for user "${newUsername}".`);

        if (oldUsername === currentUserObj?.username) {
          const updatedUserObj = list[targetIdx];
          setCurrentUserObj(updatedUserObj);
          setCurrentUser(newUsername);
          safeSetSmallItem('era_current_user', newUsername);
          safeSetSmallItem('era_current_user_obj', JSON.stringify(updatedUserObj));
          if (draftStatus === 'Inactive') {
            alert('You have set your own credential status to Inactive. You will be logged out.');
            setCurrentUser(null);
            setCurrentUserObj(null);
            setShowAdmin(false);
          }
        }
      } catch (err) {
        alert(`Failed to save access changes: ${err}`);
      }
    }
  };

  const saveAllUserDrafts = async () => {
    const usernamesWithChanges = Object.keys(editedUsers).filter(un => hasUserChanges(un));
    if (usernamesWithChanges.length === 0) return;

    const list = [...usersListState];
    let loggedOutSelf = false;
    let updatedSelfObj: User | null = null;

    // Validate all first
    for (const username of usernamesWithChanges) {
      const draft = editedUsers[username];
      if (!draft) continue;

      if (!draft.username || draft.username.trim() === '') {
        alert(`Username cannot be empty for user "${username}".`);
        return;
      }

      const otherUserExists = list.some(
        x => x.username.toLowerCase() === draft.username.toLowerCase() && x.username !== username
      );
      if (otherUserExists) {
        alert(`The username "${draft.username}" is already taken.`);
        return;
      }

      if (draft.password) {
        const pwError = validatePassword(draft.password, draft.role);
        if (pwError) {
          alert(`For user "${draft.username}": ${pwError}`);
          return;
        }
      }
    }

    // Apply changes
    for (const username of usernamesWithChanges) {
      const draft = editedUsers[username];
      const targetIdx = list.findIndex(x => x.username === username);
      if (targetIdx !== -1 && draft) {
        list[targetIdx] = { ...draft };
        if (username === currentUserObj?.username) {
          updatedSelfObj = list[targetIdx];
          if ((draft.status || 'Active') === 'Inactive') {
            loggedOutSelf = true;
          }
        }
      }
    }

    try {
      saveUsers(list);
      setEditedUsers({});
      alert('All pending user access administration changes have been successfully saved.');
      
      if (updatedSelfObj) {
        setCurrentUserObj(updatedSelfObj);
        setCurrentUser(updatedSelfObj.username);
        safeSetSmallItem('era_current_user', updatedSelfObj.username);
        safeSetSmallItem('era_current_user_obj', JSON.stringify(updatedSelfObj));
      }

      if (loggedOutSelf) {
        alert('You have deactivated your own account status. Logging out.');
        setCurrentUser(null);
        setCurrentUserObj(null);
        setShowAdmin(false);
      }
    } catch (err) {
      alert(`Failed to save changes: ${err}`);
    }
  };

  const discardUserDraft = (username: string) => {
    setEditedUsers(prev => {
      const next = { ...prev };
      delete next[username];
      return next;
    });
  };

  const discardAllUserDrafts = () => {
    setEditedUsers({});
  };

  const handleRemoveOrDeleteUser = (targetUsername: string) => {
    const targetUser = usersListState.find(u => u.username === targetUsername);
    if (!targetUser) return;
    
    const isMasterAdmin = currentUserObj?.role === 'admin' || currentUserObj?.role === 'master_admin' || currentUserObj?.role === 'ict_user_admin' || currentUserObj?.username === 'proj_1781786415663';
    const isDirAdmin = currentUserObj?.role === 'directorate_admin';
    const isPmoAdmin = currentUserObj?.role === 'pmo_admin';

    if (isMasterAdmin) {
      if (targetUsername === currentUserObj?.username || targetUsername.toLowerCase() === 'ersidoabay') {
        alert('🔒 This administrator account cannot be deleted.');
        return;
      }
      const conf = window.confirm(`Are you sure you want to permanently DELETE user "${targetUsername}" from the database? This action cannot be undone.`);
      if (!conf) return;

      const updatedUsers = usersListState.filter(u => u.username !== targetUsername);
      safeSetItem('era_users_v28', JSON.stringify(updatedUsers));
      setUsersListState(updatedUsers);
      
      const newEdited = { ...editedUsers };
      delete newEdited[targetUsername];
      setEditedUsers(newEdited);
      
      if (selectedAdminUser === targetUsername) {
         setSelectedAdminUser(null);
      }
      
      safeDeleteUser(targetUsername).catch(() => {});
      alert(`User "${targetUsername}" deleted from the database.`);
    } else if (isDirAdmin) {
      if (targetUser.assignedDirectorate !== currentUserObj?.assignedDirectorate) {
        alert(`🔒 PERMISSION RESTRICTED\n\nYou can only remove users belonging to your assigned Directorate: "${currentUserObj?.assignedDirectorate}".`);
        return;
      }

      const conf = window.confirm(`Are you sure you want to REMOVE user "${targetUsername}" from your Directorate?`);
      if (!conf) return;
      
      const updatedUsers = usersListState.map(u => 
        u.username === targetUsername ? { ...u, assignedDirectorate: '', assignedPmo: '' } : u
      );
      safeSetItem('era_users_v28', JSON.stringify(updatedUsers));
      setUsersListState(updatedUsers);
      
      const newEdited = { ...editedUsers };
      delete newEdited[targetUsername];
      setEditedUsers(newEdited);
      
      if (selectedAdminUser === targetUsername) {
         setSelectedAdminUser(null);
      }
      
      const updatedDirUser: User = { ...targetUser, assignedDirectorate: '', assignedPmo: '' };
      safeSaveSingleUser(updatedDirUser).catch(() => {});
      alert(`User "${targetUsername}" has been removed from your Directorate.`);
    } else if (isPmoAdmin) {
      if (targetUser.assignedPmo !== currentUserObj?.assignedPmo) {
        alert(`🔒 PERMISSION RESTRICTED\n\nYou can only remove users belonging to your assigned PMO: "${currentUserObj?.assignedPmo}".`);
        return;
      }

      const conf = window.confirm(`Are you sure you want to REMOVE user "${targetUsername}" from your PMO?`);
      if (!conf) return;
      
      const updatedUsers = usersListState.map(u => 
        u.username === targetUsername ? { ...u, assignedPmo: '' } : u
      );
      safeSetItem('era_users_v28', JSON.stringify(updatedUsers));
      setUsersListState(updatedUsers);
      
      const newEdited = { ...editedUsers };
      delete newEdited[targetUsername];
      setEditedUsers(newEdited);
      
      if (selectedAdminUser === targetUsername) {
         setSelectedAdminUser(null);
      }
      
      const updatedPmoUser: User = { ...targetUser, assignedPmo: '' };
      safeSaveSingleUser(updatedPmoUser).catch(() => {});
      alert(`User "${targetUsername}" has been removed from your PMO.`);
    } else {
      alert('You do not have permission to remove users.');
    }
  };

  // Self User Profile & Credentials Update Handler
  const handleSelfUpdateCredentials = async (
    updatedUser: User, 
    oldUsername: string
  ): Promise<{ success: boolean; message?: string }> => {
    try {
      const list = [...usersListState];
      const targetIdx = list.findIndex(x => x.username.toLowerCase() === oldUsername.toLowerCase());
      if (targetIdx === -1) {
        return { success: false, message: 'Current user profile could not be found in active state.' };
      }

      list[targetIdx] = { ...updatedUser };

      // Persist to local storage
      saveUsers(list);

      // Cloud Firestore synchronization
      if (oldUsername.toLowerCase() !== updatedUser.username.toLowerCase()) {
        await safeDeleteUser(oldUsername).catch(err => console.warn('Delete old username cloud notice:', err));
      }
      await safeSaveSingleUser(updatedUser).catch(err => console.warn('Save updated user cloud notice:', err));

      // Update current active logged-in session state
      setCurrentUserObj(updatedUser);
      setCurrentUser(updatedUser.username);
      safeSetSmallItem('era_current_user', updatedUser.username);
      safeSetSmallItem('era_current_user_obj', JSON.stringify(updatedUser));

      return { 
        success: true, 
        message: 'Your credentials have been successfully updated and synchronized.' 
      };
    } catch (err: any) {
      console.error('Failed to update credentials:', err);
      return { 
        success: false, 
        message: err?.message || 'Failed to update credentials. Please try again.' 
      };
    }
  };

  // Multi-Device Sign-in Record Revocation Handlers
  const handleRemoveOtherDeviceRecords = async (keptDeviceId: string): Promise<{ success: boolean; message?: string }> => {
    if (!currentUserObj) {
      return { success: false, message: 'No active user session found.' };
    }
    try {
      const updatedUser = removeOtherDeviceRecords(currentUserObj, keptDeviceId);
      const res = await handleSelfUpdateCredentials(updatedUser, currentUserObj.username);

      // Broadcast session revocation across windows & tabs
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        try {
          const bc = new BroadcastChannel('era_frontend_sync');
          bc.postMessage({
            type: 'SESSIONS_REVOKED',
            username: currentUserObj.username,
            keptDeviceId,
            timestamp: new Date().toISOString()
          });
          bc.close();
        } catch {}

        try {
          const eraBc = new BroadcastChannel('era_broadcast_channel');
          eraBc.postMessage({
            type: 'SESSIONS_REVOKED',
            username: currentUserObj.username,
            keptDeviceId,
            timestamp: new Date().toISOString()
          });
          eraBc.close();
        } catch {}
      }

      return res;
    } catch (err: any) {
      console.error('Failed to remove other device records:', err);
      return { success: false, message: err?.message || 'Failed to remove other device records.' };
    }
  };

  const handleRemoveSpecificDeviceRecord = async (recordId: string): Promise<{ success: boolean; message?: string }> => {
    if (!currentUserObj) {
      return { success: false, message: 'No active user session found.' };
    }
    try {
      const updatedUser = removeSpecificDeviceRecord(currentUserObj, recordId);
      const res = await handleSelfUpdateCredentials(updatedUser, currentUserObj.username);
      return res;
    } catch (err: any) {
      console.error('Failed to remove device record:', err);
      return { success: false, message: err?.message || 'Failed to remove device record.' };
    }
  };

  // Standalone Backend Live Sync State and Managers
  const [isSyncAutoSuspendDisabled, setIsSyncAutoSuspendDisabled] = useState(() => {
    return localStorage.getItem('era_sync_disable_autosuspend') !== 'false';
  });
  const [syncSuspended, setSyncSuspended] = useState(() => isSyncSuspended());

  const handleToggleSyncAutoSuspend = (checked: boolean) => {
    setIsSyncAutoSuspendDisabled(checked);
    safeSetSmallItem('era_sync_disable_autosuspend', checked ? 'true' : 'false');
    reactivateSync().then(() => {
      setSyncSuspended(false);
    }).catch(() => {});
  };

  const handleManualReactivateSync = async () => {
    try {
      await reactivateSync();
      setSyncSuspended(false);
      const cloudData = await safeFetchProjects();
      if (cloudData && cloudData.length > 0) {
        setProjects(cloudData.map(syncProjectPayment));
      }
    } catch (err) {
      console.warn('Manual reactivation failed:', err);
    }
  };

  // -------------------------------------------------------------------------
  // Relational Cloud SQL Database Sync, Client Validation & Offline Support Daemon
  // -------------------------------------------------------------------------
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [offlineQueueLength, setOfflineQueueLength] = useState(0);
  const [syncLogs, setSyncLogs] = useState<any[]>([]);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [isBatchSyncing, setIsBatchSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);

  // Sync log fetching helper
  const fetchSyncLogs = async () => {
    try {
      const logs = await safeFetchSyncLogs();
      setSyncLogs(logs);
    } catch {
      setSyncLogs(getLocalSyncLogs());
    }
  };

// Lock to prevent concurrent sync executions
let isSyncingQueueRunning = false;

  // Trigger flushing offline queue to the server (conflict-resolution: last write wins)
  const triggerOfflineQueueSync = async () => {
    if (isSyncingQueueRunning) return;
    try {
      isSyncingQueueRunning = true;
      const queueStr = localStorage.getItem('era_offline_sync_queue') || '[]';
      const queue: Project[] = JSON.parse(queueStr);
      if (queue.length === 0) {
        isSyncingQueueRunning = false;
        return;
      }

      setIsSyncingQueue(true);
      console.log(`Starting background sync of ${queue.length} offline project updates to active databases...`);

      const remaining: Project[] = [];
      const results = await Promise.allSettled(queue.map(proj => safeSyncProject(proj, true)));
      results.forEach((res, index) => {
        if (res.status === 'rejected') {
          console.warn(`Failed to sync project ${queue[index].id}, keeping in offline queue:`, res.reason);
          remaining.push(queue[index]);
        } else {
          console.log(`Successfully synchronized enqueued project with all active databases: ${queue[index].name}`);
        }
      });

      safeSetItem('era_offline_sync_queue', JSON.stringify(remaining));
      setOfflineQueueLength(remaining.length);
      setLastSyncTime(new Date().toLocaleTimeString());
      fetchSyncLogs();
    } catch (e) {
      console.error('Error during offline queue sync processing:', e);
    } finally {
      setIsSyncingQueue(false);
      isSyncingQueueRunning = false;
    }
  };

let isBatchSyncRunning = false;

  const handleBatchSyncNow = async () => {
    if (isBatchSyncRunning) return;
    try {
      isBatchSyncRunning = true;
      const queueStr = localStorage.getItem('era_offline_sync_queue') || '[]';
      const queue: Project[] = JSON.parse(queueStr);
      if (queue.length === 0) {
        alert('No pending local changes in the offline queue to synchronize.');
        isBatchSyncRunning = false;
        return;
      }

      setIsBatchSyncing(true);
      console.log(`Starting high-priority manual batch synchronization of ${queue.length} pending local changes...`);

      // Clear/Synchronize local queue updates to backend Express REST API
      const remaining: Project[] = [];
      const results = await Promise.allSettled(queue.map(proj => safeSyncProject(proj, true)));
      results.forEach((res, index) => {
        if (res.status === 'rejected') {
          console.warn(`Failed to sync project ${queue[index].id}, keeping in offline queue:`, res.reason);
          remaining.push(queue[index]);
        }
      });

      safeSetItem('era_offline_sync_queue', JSON.stringify(remaining));
      setOfflineQueueLength(remaining.length);
      setLastSyncTime(new Date().toLocaleTimeString());
      fetchSyncLogs();

      if (remaining.length === 0) {
        alert('Batch synchronization completed successfully! All pending changes have been synchronized with the database.');
      } else {
        alert(`Batch synchronization finished. ${remaining.length} items could not be synchronized and remain in the offline queue.`);
      }
    } catch (error) {
      console.error('Error during manual batch synchronization:', error);
      alert('Failed to perform batch synchronization. Please try again.');
    } finally {
      setIsBatchSyncing(false);
      isBatchSyncRunning = false;
    }
  };

  // Hook to monitor connection and synchronize offline queue
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      triggerOfflineQueueSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    let syncLogDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    const handleSyncLogRecorded = () => {
      if (syncLogDebounceTimer) return;
      syncLogDebounceTimer = setTimeout(() => {
        syncLogDebounceTimer = null;
        setSyncLogs(getLocalSyncLogs());
      }, 1000);
    };
    window.addEventListener('sync_log_recorded', handleSyncLogRecorded);

    // Initial check of offline queue length
    const checkQueue = () => {
      try {
        const queueStr = localStorage.getItem('era_offline_sync_queue') || '[]';
        const queue = JSON.parse(queueStr);
        setOfflineQueueLength(queue.length);
      } catch {
        setOfflineQueueLength(0);
      }
    };

    checkQueue();
    fetchSyncLogs();

    const isAdminUser = (u: User | null): boolean => {
      if (!u) return false;
      const r = u.role;
      const uname = (u.username || '').toLowerCase();
      return Boolean(
        r === 'admin' ||
        r === 'master_admin' ||
        r === 'cpm_admin' ||
        r === 'ict_user_admin' ||
        r === 'directorate_admin' ||
        r === 'pmo_admin' ||
        u.username === 'proj_1781786415663' ||
        uname.includes('ersido')
      );
    };

    const mergeAndApplyUsers = (cloudUsers: User[]) => {
      if (!cloudUsers || !Array.isArray(cloudUsers)) return;
      const prev = usersListStateRef.current;

      const urgentUsers: User[] = [];
      cloudUsers.forEach(cu => {
        if (cu?.isPendingApproval) {
          const existingInPrev = prev.find(pu => pu.username.toLowerCase() === cu.username.toLowerCase());
          const wasPendingInPrev = existingInPrev && existingInPrev.isPendingApproval;

          const prevSignTime = existingInPrev?.lastSignInApprovalRequestedAt ? new Date(existingInPrev.lastSignInApprovalRequestedAt).getTime() : 0;
          const cuSignTime = cu.lastSignInApprovalRequestedAt ? new Date(cu.lastSignInApprovalRequestedAt).getTime() : 0;
          const isNewSignInAttempt = cuSignTime > 0 && cuSignTime > prevSignTime;

          if (!wasPendingInPrev || isNewSignInAttempt) {
            urgentUsers.push(cu);
          }
        }
      });

      const map = new Map<string, User>();
      prev.forEach(u => { if (u?.username) map.set(u.username.toLowerCase(), u); });
      cloudUsers.forEach(u => {
        if (u?.username) {
          const lower = u.username.toLowerCase();
          const existing = map.get(lower);
          map.set(lower, existing ? { ...existing, ...u } : u);
        }
      });
      const merged = deduplicateUsers(Array.from(map.values()));
      const didChange = JSON.stringify(prev) !== JSON.stringify(merged);

      if (urgentUsers.length > 0 && isAdminUser(currentUserObjRef.current)) {
        urgentUsers.forEach(u => dismissedUsernamesRef.current.delete(u.username.toLowerCase()));
        playApprovalChime();
        setPendingUserPopups(prevPopups => {
          const pMap = new Map<string, User>();
          urgentUsers.forEach(u => pMap.set(u.username.toLowerCase(), u));
          prevPopups.forEach(u => {
            if (!pMap.has(u.username.toLowerCase())) pMap.set(u.username.toLowerCase(), u);
          });
          return Array.from(pMap.values());
        });
      }

      if (!didChange) return;

      usersListStateRef.current = merged;
      setUsersListState(merged);
      scheduleDebouncedSetItem('era_users_v28', () => JSON.stringify(merged), 1500);

      const prevUser = currentUserObjRef.current;
      if (prevUser && prevUser.username) {
        const updatedSelf = merged.find(u => u.username.toLowerCase() === prevUser.username.toLowerCase());
        if (
          updatedSelf &&
          (
            updatedSelf.isPendingApproval !== prevUser.isPendingApproval ||
            updatedSelf.status !== prevUser.status ||
            updatedSelf.role !== prevUser.role ||
            JSON.stringify(updatedSelf.accessibleProjects) !== JSON.stringify(prevUser.accessibleProjects) ||
            JSON.stringify(updatedSelf.assignedPages) !== JSON.stringify(prevUser.assignedPages)
          )
        ) {
          safeSetSmallItem('era_current_user_obj', JSON.stringify(updatedSelf));
          currentUserObjRef.current = updatedSelf;
          setCurrentUserObj(updatedSelf);
        }
      }
    };

    mergeAndApplyUsersRef.current = mergeAndApplyUsers;

    // Handle real-time Open-Ended WebSocket connection
    let isDisposed = false;
    let wsSocket: WebSocket | null = null;
    let wsInitTimeout: ReturnType<typeof setTimeout> | null = null;
    let wsReconnectTimeout: ReturnType<typeof setTimeout> | null = null;
    let wsPingInterval: ReturnType<typeof setInterval> | null = null;

    const handleRealtimePayload = (payload: any) => {
      if (!payload || payload.type === 'pong') return;
      if (payload.type === 'users_update' && Array.isArray(payload.data)) {
        mergeAndApplyUsers(payload.data);
      } else if (payload.type === 'user_upsert' && payload.data && payload.data.username) {
        mergeAndApplyUsers([payload.data as User]);
      } else if (payload.type === 'user_delete' && payload.data?.username) {
        const deletedKey = String(payload.data.username).toLowerCase();
        setUsersListState(prev => {
          const next = prev.filter(u => u.username.toLowerCase() !== deletedKey);
          if (next.length === prev.length) return prev;
          scheduleDebouncedSetItem('era_users_v28', () => JSON.stringify(next), 1500);
          return next;
        });
      } else if (payload.type === 'approvals_update' && Array.isArray(payload.data)) {
        setPendingApprovals(payload.data);
        scheduleDebouncedSetItem('era_appr_v28', () => JSON.stringify(payload.data), 1500);
      } else if (payload.type === 'project_update' && payload.data) {
        const incoming = syncProjectPayment(payload.data);
        setProjects(prev => {
          const idx = prev.findIndex(p => p.id === incoming.id);
          let updated;
          if (idx === -1) updated = [...prev, incoming];
          else {
            updated = [...prev];
            updated[idx] = incoming;
          }
          scheduleDebouncedSetItem('era_proj_v28', () => JSON.stringify(updated), 1500);
          return updated;
        });
      } else if (payload.type === 'project_delete' && payload.data?.id) {
        setProjects(prev => {
          const updated = prev.filter(p => p.id !== payload.data.id);
          scheduleDebouncedSetItem('era_proj_v28', () => JSON.stringify(updated), 1500);
          return updated;
        });
      } else if (payload.type === 'config_update' && payload.data) {
        if (payload.data.pmos) setPmos(payload.data.pmos);
        if (payload.data.directorates) setProgramDirectorates(payload.data.directorates);
      }
    };

    const MAX_WS_RECONNECT_ATTEMPTS = 6;
    let wsFailedAttempts = 0;
    const scheduleWsReconnect = () => {
      if (isDisposed || wsFailedAttempts >= MAX_WS_RECONNECT_ATTEMPTS) return;
      const delay = Math.min(30000, 1000 * Math.pow(2, wsFailedAttempts)) + Math.floor(Math.random() * 1500);
      if (wsReconnectTimeout) clearTimeout(wsReconnectTimeout);
      wsReconnectTimeout = setTimeout(() => { void initWebSocket(); }, delay);
    };

    const initWebSocket = async () => {
      if (isDisposed || typeof window === 'undefined' || typeof window.WebSocket !== 'function') return;
      const host = window.location.hostname || '';
      if (
        window.location.protocol === 'file:' ||
        host.includes('github.io') ||
        host.includes('gitlab.io') ||
        host.startsWith('ais-pre-')
      ) {
        return;
      }
      if (wsFailedAttempts >= MAX_WS_RECONNECT_ATTEMPTS) return;
      if (wsSocket && (wsSocket.readyState === WebSocket.OPEN || wsSocket.readyState === WebSocket.CONNECTING)) return;

      try {
        // Verify backend WebSocket capability before opening a socket (prevents console errors in static/HTTP-only previews)
        const healthRes = await fetch('/api/health', { cache: 'no-store' });
        const contentType = healthRes.headers.get('content-type') || '';
        if (!healthRes.ok || !contentType.includes('application/json')) return;
        const healthData = await healthRes.json();
        if (!healthData?.websocket || isDisposed) return;

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws`;
        const nextSocket = new WebSocket(wsUrl);
        wsSocket = nextSocket;
        globalWsRef.current = nextSocket;

        nextSocket.onopen = () => {
          if (isDisposed) {
            try { nextSocket.close(1000, 'Disposed before open'); } catch {}
            return;
          }
          wsFailedAttempts = 0;
          if (activeProjectIdRef.current) {
            try {
              nextSocket.send(JSON.stringify({ type: 'subscribe_project', projectId: activeProjectIdRef.current }));
            } catch {}
          }
          if (wsPingInterval) clearInterval(wsPingInterval);
          wsPingInterval = setInterval(() => {
            if (nextSocket.readyState === WebSocket.OPEN) {
              try { nextSocket.send(JSON.stringify({ type: 'ping' })); } catch {}
            }
          }, 25000);
        };

        nextSocket.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            handleRealtimePayload(payload);
          } catch {}
        };

        nextSocket.onerror = () => {
          wsFailedAttempts++;
        };

        nextSocket.onclose = () => {
          if (wsPingInterval) {
            clearInterval(wsPingInterval);
            wsPingInterval = null;
          }
          if (wsSocket === nextSocket) wsSocket = null;
          if (globalWsRef.current === nextSocket) globalWsRef.current = null;
          if (isDisposed) return;
          scheduleWsReconnect();
        };
      } catch {
        wsFailedAttempts++;
        scheduleWsReconnect();
      }
    };

    // Real-time synchronization powered directly by Cloud Firestore client listeners
    let unsubscribeUsersListener: (() => void) | null = null;
    let unsubscribeProjectsListener: (() => void) | null = null;
    let unsubscribeDeletedProjectsListener: (() => void) | null = null;
    let unsubscribeApprovalsListener: (() => void) | null = null;
    let unsubscribeConfigListener: (() => void) | null = null;
    let unsubscribeScoringWeightsListener: (() => void) | null = null;
    let unsubscribeRiskWeightsListener: (() => void) | null = null;

    // Helper to immediately purge any deleted projects from memory, local storage, queues, and active view across all clients
    const applyGlobalProjectDeletions = (deletedIds: string[]) => {
      if (!deletedIds || deletedIds.length === 0) return;
      const delSet = new Set(deletedIds);

      // 1. Update local storage deleted IDs tombstone ledger
      try {
        const existingStr = localStorage.getItem('era_deleted_project_ids') || '[]';
        const existingIds: string[] = JSON.parse(existingStr);
        const union = Array.from(new Set([...existingIds, ...deletedIds]));
        safeSetSmallItem('era_deleted_project_ids', JSON.stringify(union));
      } catch {}

      // 2. Filter from offline sync queue
      try {
        const queueStr = localStorage.getItem('era_offline_sync_queue') || '[]';
        const queue: Project[] = JSON.parse(queueStr);
        const filteredQueue = queue.filter(p => !delSet.has(p.id));
        safeSetItem('era_offline_sync_queue', JSON.stringify(filteredQueue));
        setOfflineQueueLength(filteredQueue.length);
      } catch {}

      // 3. Purge from active projects state and localStorage cache (skip no-op re-renders & writes)
      setProjects(prev => {
        const filtered = prev.filter(p => !delSet.has(p.id));
        if (filtered.length === prev.length) return prev;
        scheduleDebouncedSetItem('era_proj_v28', () => JSON.stringify(filtered), 800);
        return filtered;
      });

      // 4. Purge from pending approvals (skip no-op re-renders & writes)
      setPendingApprovals(prev => {
        const filtered = prev.filter(a => !delSet.has(a.projectId));
        if (filtered.length === prev.length) return prev;
        scheduleDebouncedSetItem('era_appr_v28', () => JSON.stringify(filtered), 800);
        return filtered;
      });

      // 5. If any connected user is actively looking at one of the deleted projects, redirect immediately (ref avoids stale closure)
      const activeId = activeProjectIdRef.current;
      if (activeId && delSet.has(activeId)) {
        setCurrentProjectId(null);
        setCurrentProject(null);
        localStorage.removeItem('era_current_project_id');
        setCurrentPage('projects');
      }
    };

    const teardownFirestoreListeners = () => {
      if (unsubscribeDeletedProjectsListener) { try { unsubscribeDeletedProjectsListener(); } catch {} unsubscribeDeletedProjectsListener = null; }
      if (unsubscribeUsersListener) { try { unsubscribeUsersListener(); } catch {} unsubscribeUsersListener = null; }
      if (unsubscribeProjectsListener) { try { unsubscribeProjectsListener(); } catch {} unsubscribeProjectsListener = null; }
      if (unsubscribeApprovalsListener) { try { unsubscribeApprovalsListener(); } catch {} unsubscribeApprovalsListener = null; }
      if (unsubscribeConfigListener) { try { unsubscribeConfigListener(); } catch {} unsubscribeConfigListener = null; }
      if (unsubscribeScoringWeightsListener) { try { unsubscribeScoringWeightsListener(); } catch {} unsubscribeScoringWeightsListener = null; }
      if (unsubscribeRiskWeightsListener) { try { unsubscribeRiskWeightsListener(); } catch {} unsubscribeRiskWeightsListener = null; }
    };

    const handleListenerError = (err: any) => {
      handleFsError(err);
      if (isSyncSuspended()) {
        teardownFirestoreListeners();
      }
    };

    try {
      // 0. Defer WebSocket startup slightly so React StrictMode double-mount cleanup cancels cleanly before opening
      wsInitTimeout = setTimeout(() => { void initWebSocket(); }, 150);

      if (!isSyncSuspended()) {
        // 1. Listen incrementally for real-time project deletions (bounded)
        unsubscribeDeletedProjectsListener = onSnapshot(query(collection(db, 'deleted_projects'), limit(500)), (snapshot) => {
          if (!snapshot) return;
          const remoteDeletedIds: string[] = [];
          snapshot.docChanges().forEach(change => {
            if (change.type === 'added' || change.type === 'modified') {
              const data = change.doc.data();
              if (data && data.id) remoteDeletedIds.push(data.id);
              else if (change.doc.id) remoteDeletedIds.push(change.doc.id);
            }
          });
          if (remoteDeletedIds.length > 0) {
            applyGlobalProjectDeletions(remoteDeletedIds);
          }
        }, handleListenerError);

        // 2. Users listener is scoped to role inside a dedicated useEffect below so non-admins only listen to their own doc.

        // 3. Listen incrementally for live projects changes (bounded)
        unsubscribeProjectsListener = onSnapshot(query(collection(db, 'projects'), limit(500)), (snapshot) => {
          if (!snapshot) return;
          const changes = snapshot.docChanges();
          if (changes.length === 0) return;

          let deletedIds: string[] = [];
          try {
            const delStr = localStorage.getItem('era_deleted_project_ids') || '[]';
            deletedIds = JSON.parse(delStr);
          } catch {}
          const delSet = new Set(deletedIds);

          const upserts: Project[] = [];
          const removedDocIds: string[] = [];
          changes.forEach(change => {
            if (change.type === 'removed') {
              removedDocIds.push(change.doc.id);
            } else {
              const data = change.doc.data() as Project;
              if (data && data.id && !delSet.has(data.id)) {
                upserts.push(syncProjectPayment(data));
              }
            }
          });

          if (removedDocIds.length > 0) {
            applyGlobalProjectDeletions(removedDocIds);
          }
          if (upserts.length === 0) return;

          setProjects(prev => {
            const merged = [...prev.filter(p => !delSet.has(p.id))];
            upserts.forEach(inc => {
              const idx = merged.findIndex(p => p.id === inc.id);
              if (idx === -1) {
                merged.push(inc);
              } else {
                const existing = merged[idx];
                const existingTime = existing.lastModifiedAt ? new Date(existing.lastModifiedAt).getTime() : 0;
                const incTime = inc.lastModifiedAt ? new Date(inc.lastModifiedAt).getTime() : 0;
                const existingImgs = Array.isArray(existing.images) ? existing.images.filter(Boolean) : [];
                const incImgs = Array.isArray(inc.images) ? inc.images.filter(Boolean) : [];
                const preserveExistingImages =
                  ((inc as any).__firestoreImagesTruncated || incTime === existingTime) &&
                  existingImgs.length > incImgs.length;
                if (incTime >= existingTime) {
                  merged[idx] = preserveExistingImages ? { ...inc, images: existingImgs } : inc;
                }
              }
            });
            const filtered = merged.filter(p => !delSet.has(p.id));
            scheduleDebouncedSetItem('era_proj_v28', () => JSON.stringify(filtered), 1500);
            return filtered;
          });
        }, handleListenerError);

        // 4. Listen incrementally for approvals (bounded)
        unsubscribeApprovalsListener = onSnapshot(query(collection(db, 'approvals'), limit(500)), (snapshot) => {
          if (!snapshot) return;
          const changes = snapshot.docChanges();
          if (changes.length === 0) return;

          let deletedIds: string[] = [];
          try {
            const delStr = localStorage.getItem('era_deleted_project_ids') || '[]';
            deletedIds = JSON.parse(delStr);
          } catch {}
          const delSet = new Set(deletedIds);

          setPendingApprovals(prev => {
            const map = new Map<string, ApprovalRequest>();
            prev.forEach(a => {
              if (a && a.id && !delSet.has(a.projectId)) map.set(a.id, a);
            });
            changes.forEach(change => {
              if (change.type === 'removed') {
                map.delete(change.doc.id);
              } else {
                const data = change.doc.data() as ApprovalRequest;
                if (data && data.id && !delSet.has(data.projectId)) {
                  map.set(data.id, data);
                }
              }
            });
            const next = Array.from(map.values());
            scheduleDebouncedSetItem('era_appr_v28', () => JSON.stringify(next), 1500);
            return next;
          });
        }, handleListenerError);

        // 5. Listen for taxonomy configuration
        unsubscribeConfigListener = onSnapshot(doc(db, 'config', 'taxonomy'), (docSnap) => {
          if (docSnap && docSnap.exists()) {
            const data = docSnap.data();
            if (data && Array.isArray(data.pmos)) setPmos(data.pmos);
            if (data && Array.isArray(data.directorates)) setProgramDirectorates(data.directorates);
          }
        }, handleListenerError);

        // 6. Listen for scoring weights configuration database
        unsubscribeScoringWeightsListener = onSnapshot(doc(db, 'config', 'scoring_weights'), (docSnap) => {
          if (docSnap && docSnap.exists()) {
            const data = docSnap.data();
            if (data && data.contractorWeights) {
              const normalized = normalizeContractorScoringWeights(data.contractorWeights);
              setContractorWeights(normalized);
              safeSetSmallItem('era_contractor_scoring_weights', JSON.stringify(normalized));
            }
            if (data && data.consultantWeights) {
              const normalizedCons = normalizeConsultantScoringWeights(data.consultantWeights);
              setConsultantWeights(normalizedCons);
              safeSetSmallItem('era_consultant_scoring_weights', JSON.stringify(normalizedCons));
            }
          }
        }, handleListenerError);

        // 7. Listen for global standard risk evaluation weights (G8) across all projects
        unsubscribeRiskWeightsListener = onSnapshot(doc(db, 'config', 'risk_evaluation_weights'), (docSnap) => {
          if (docSnap && docSnap.exists()) {
            const data = docSnap.data();
            if (data && data.riskEvaluationWeights && typeof data.riskEvaluationWeights === 'object') {
              const normalized = setStandardRiskEvaluationWeights(data.riskEvaluationWeights, true);
              setStandardRiskWeights(normalized);
            }
          }
        }, handleListenerError);
      }
    } catch (e) {
      handleListenerError(e);
    }

    const pollAllBackendData = () => {
      // Polling is disabled to accommodate >4000 users and prevent quota exhaustion.
      // Firestore onSnapshot listeners already provide real-time updates without heavy polling.
      if (!navigator.onLine) return;
    };

    // Cross-tab and local state synchronization listener
    const reloadLocalState = () => {
      try {
        const localProjsStr = localStorage.getItem('era_proj_v28');
        if (localProjsStr) {
          const parsed = JSON.parse(localProjsStr);
          if (Array.isArray(parsed) && parsed.length > 0) {
            let deletedIds: string[] = [];
            try {
              const delStr = localStorage.getItem('era_deleted_project_ids') || '[]';
              deletedIds = JSON.parse(delStr);
            } catch {}
            const filtered = parsed.filter((p: Project) => !deletedIds.includes(p.id));
            const hasCompacted = filtered.some((p: any) => Boolean(p?.__mediaCompactedInIdb));
            if (hasCompacted) {
              void idbGetItem('era_proj_v28').then((idbRaw) => {
                if (!idbRaw) return;
                try {
                  const idbParsed = JSON.parse(idbRaw);
                  if (Array.isArray(idbParsed) && idbParsed.length > 0) {
                    setProjects(idbParsed.filter((p: Project) => !deletedIds.includes(p.id)).map((p: any) => syncProjectPayment(normalizeProject(p))));
                  }
                } catch {}
              });
            } else {
              setProjects(prev => {
                const prevById = new Map<string, Project>(prev.map(p => [p.id, p]));
                return filtered.map((p: any) => {
                  const norm = syncProjectPayment(normalizeProject(p));
                  const prevProj = prevById.get(norm.id);
                  if (prevProj && (norm.images || []).length === 0 && (prevProj.images || []).length > 0 && p.__mediaCompactedInIdb) {
                    return { ...norm, images: prevProj.images };
                  }
                  return norm;
                });
              });
            }
          }
        }
        const localUsersStr = localStorage.getItem('era_users_v28');
        if (localUsersStr) {
          const parsedUsers = JSON.parse(localUsersStr);
          if (Array.isArray(parsedUsers) && parsedUsers.length > 0) {
            mergeAndApplyUsers(parsedUsers);
          }
        }
        const localApprStr = localStorage.getItem('era_appr_v28');
        if (localApprStr) {
          const parsedAppr = JSON.parse(localApprStr);
          if (Array.isArray(parsedAppr)) {
            setPendingApprovals(parsedAppr);
          }
        }
        const localRiskWeightsStr = localStorage.getItem(RISK_EVALUATION_WEIGHTS_STORAGE_KEY);
        if (localRiskWeightsStr) {
          const parsedRiskWeights = JSON.parse(localRiskWeightsStr);
          if (parsedRiskWeights && typeof parsedRiskWeights === 'object') {
            setStandardRiskWeights(setStandardRiskEvaluationWeights(parsedRiskWeights, false));
          }
        }
      } catch (e) {
        console.warn('Local state reload notice:', e);
      }
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith('era_')) {
        reloadLocalState();
      }
    };

    window.addEventListener('storage', handleStorageChange);

    let broadcastChannel: BroadcastChannel | null = null;
    let eraChannel: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && typeof window.BroadcastChannel === 'function') {
      try {
        broadcastChannel = new BroadcastChannel('era_frontend_sync');
        broadcastChannel.onmessage = (event) => {
          // Ignore this tab's own storage_update broadcasts to eliminate self-reload echo loops
          if (event.data?.type === 'storage_update' && event.data?.sourceTabId === TAB_INSTANCE_ID) {
            return;
          }
          if (event.data?.type === 'SESSIONS_REVOKED') {
            const { username, keptDeviceId } = event.data;
            const currentDevId = getCurrentDeviceId();
            const activeUser = localStorage.getItem('era_current_user');
            if (activeUser && activeUser.toLowerCase() === (username || '').toLowerCase()) {
              if (currentDevId !== keptDeviceId) {
                handleLogout();
                alert('🔒 Session Terminated: Your sign-in record on this device was removed from another active session.');
                return;
              }
            }
          }
          if (event.data?.type === 'USER_REGISTRATION_SUBMITTED' || event.data?.type === 'USER_SIGNIN_APPROVAL_REQUESTED') {
            const user = event.data.user as User;
            if (user && user.username && isAdminUser(currentUserObjRef.current)) {
              dismissedUsernamesRef.current.delete(user.username.toLowerCase());
              playApprovalChime();
              setUsersListState(prev => {
                const exists = prev.some(u => u.username.toLowerCase() === user.username.toLowerCase());
                if (exists) {
                  return prev.map(u => u.username.toLowerCase() === user.username.toLowerCase() ? { ...u, ...user, isPendingApproval: true } : u);
                }
                return [...prev, user];
              });
              setPendingUserPopups(prev => {
                const filtered = prev.filter(p => p.username.toLowerCase() !== user.username.toLowerCase());
                return [user, ...filtered];
              });
            }
            return;
          }
          reloadLocalState();
        };
      } catch (e) {}

      try {
        eraChannel = new BroadcastChannel('era_broadcast_channel');
        eraChannel.onmessage = (event) => {
          if (event.data?.type === 'PROJECT_DELETED' && event.data.id) {
            applyGlobalProjectDeletions([event.data.id]);
          } else if (event.data?.type === 'USER_REGISTRATION_SUBMITTED' || event.data?.type === 'USER_SIGNIN_APPROVAL_REQUESTED') {
            const user = event.data.user as User;
            if (user && user.username && isAdminUser(currentUserObjRef.current)) {
              dismissedUsernamesRef.current.delete(user.username.toLowerCase());
              playApprovalChime();
              setUsersListState(prev => {
                const exists = prev.some(u => u.username.toLowerCase() === user.username.toLowerCase());
                if (exists) {
                  return prev.map(u => u.username.toLowerCase() === user.username.toLowerCase() ? { ...u, ...user, isPendingApproval: true } : u);
                }
                return [...prev, user];
              });
              setPendingUserPopups(prev => {
                const filtered = prev.filter(p => p.username.toLowerCase() !== user.username.toLowerCase());
                return [user, ...filtered];
              });
            }
          } else {
            reloadLocalState();
          }
        };
      } catch (e) {}
    }

    const handleProjectGloballyDeleted = (e: any) => {
      if (e.detail?.id) {
        applyGlobalProjectDeletions([e.detail.id]);
      }
    };
    window.addEventListener('project_globally_deleted', handleProjectGloballyDeleted);

    const handleNewUserRegisteredEvent = (e: any) => {
      const newUser = e.detail as User;
      if (newUser && newUser.username && isAdminUser(currentUserObjRef.current)) {
        dismissedUsernamesRef.current.delete(newUser.username.toLowerCase());
        playApprovalChime();
        setUsersListState(prev => {
          const exists = prev.some(u => u.username.toLowerCase() === newUser.username.toLowerCase());
          if (exists) {
            return prev.map(u => u.username.toLowerCase() === newUser.username.toLowerCase() ? { ...u, ...newUser, isPendingApproval: true } : u);
          }
          return [...prev, newUser];
        });
        setPendingUserPopups(prev => {
          const filtered = prev.filter(p => p.username.toLowerCase() !== newUser.username.toLowerCase());
          return [newUser, ...filtered];
        });
      }
    };
    window.addEventListener('new_user_registered', handleNewUserRegisteredEvent);
    window.addEventListener('user_requested_signin_approval', handleNewUserRegisteredEvent);

    // Run initial sync on mount (do NOT push usersListState on boot to prevent 10k-user write storms)
    pollAllBackendData();

    const intervalMs = 15000 + Math.floor(Math.random() * 3000);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      checkQueue();
      const suspended = isSyncSuspended();
      setSyncSuspended(suspended);
      if (navigator.onLine) {
        triggerOfflineQueueSync();
        pollAllBackendData();
      }
    }, intervalMs);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('sync_log_recorded', handleSyncLogRecorded);
      if (syncLogDebounceTimer) clearTimeout(syncLogDebounceTimer);
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('project_globally_deleted', handleProjectGloballyDeleted);
      window.removeEventListener('new_user_registered', handleNewUserRegisteredEvent);
      window.removeEventListener('user_requested_signin_approval', handleNewUserRegisteredEvent);
      isDisposed = true;
      if (broadcastChannel) {
        try { broadcastChannel.close(); } catch (e) {}
      }
      if (eraChannel) {
        try { eraChannel.close(); } catch (e) {}
      }
      if (wsInitTimeout) {
        clearTimeout(wsInitTimeout);
        wsInitTimeout = null;
      }
      if (wsReconnectTimeout) {
        clearTimeout(wsReconnectTimeout);
        wsReconnectTimeout = null;
      }
      if (wsPingInterval) {
        clearInterval(wsPingInterval);
        wsPingInterval = null;
      }
      if (wsSocket) {
        const socketToClose = wsSocket;
        wsSocket = null;
        socketToClose.onmessage = null;
        socketToClose.onerror = null;
        socketToClose.onclose = null;
        if (socketToClose.readyState === WebSocket.OPEN) {
          socketToClose.onopen = null;
          try { socketToClose.close(1000, 'Client cleanup'); } catch {}
        } else if (socketToClose.readyState === WebSocket.CONNECTING) {
          socketToClose.onopen = () => {
            try { socketToClose.close(1000, 'Deferred client cleanup'); } catch {}
          };
        }
      }
      globalWsRef.current = null;
      teardownFirestoreListeners();
      clearInterval(interval);
    };
  }, []);

  // Role-scoped users listener: admins subscribe incrementally (bounded); regular users listen ONLY to their own document (1 read)
  useEffect(() => {
    const username = currentUserObj?.username?.trim();
    if (!username || isSyncSuspended()) return undefined;
    const role = currentUserObj?.role;
    const isAdminListenerRole = Boolean(
      role === 'admin' ||
      role === 'master_admin' ||
      role === 'cpm_admin' ||
      role === 'ict_user_admin' ||
      role === 'directorate_admin' ||
      role === 'pmo_admin' ||
      username === 'proj_1781786415663' ||
      username.toLowerCase().includes('ersido')
    );

    const onListenerError = (err: any) => {
      handleFsError(err);
    };

    if (isAdminListenerRole) {
      const unsubscribe = onSnapshot(query(collection(db, 'users'), limit(1000)), (snapshot) => {
        if (!snapshot) return;
        const changes = snapshot.docChanges();
        if (changes.length === 0) return;
        const upserts: User[] = [];
        const removedKeys: string[] = [];
        changes.forEach(change => {
          if (change.type === 'removed') {
            removedKeys.push(change.doc.id.toLowerCase());
          } else {
            const data = change.doc.data() as User;
            if (data && data.username) upserts.push(data);
          }
        });
        if (removedKeys.length > 0) {
          const removedSet = new Set(removedKeys);
          setUsersListState(prev => {
            const next = prev.filter(u => !removedSet.has(u.username.toLowerCase()));
            if (next.length === prev.length) return prev;
            scheduleDebouncedSetItem('era_users_v28', () => JSON.stringify(next), 1500);
            return next;
          });
        }
        if (upserts.length > 0) {
          mergeAndApplyUsersRef.current(upserts);
        }
      }, onListenerError);
      return () => { try { unsubscribe(); } catch {} };
    } else {
      const unsubscribe = onSnapshot(doc(db, 'users', username.toLowerCase()), (docSnap) => {
        if (docSnap && docSnap.exists()) {
          const data = docSnap.data() as User;
          if (data && data.username) {
            mergeAndApplyUsersRef.current([data]);
          }
        }
      }, onListenerError);
      return () => { try { unsubscribe(); } catch {} };
    }
  }, [currentUserObj?.username, currentUserObj?.role]);

  // Subscribe/unsubscribe WebSocket project rooms when switching projects so broadcasts fan out only to viewers of that project
  useEffect(() => {
    const ws = globalWsRef.current;
    if (!currentProjectId) return undefined;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'subscribe_project', projectId: currentProjectId }));
      } catch {}
    }
    return () => {
      const activeWs = globalWsRef.current;
      if (activeWs && activeWs.readyState === WebSocket.OPEN) {
        try {
          activeWs.send(JSON.stringify({ type: 'unsubscribe_project', projectId: currentProjectId }));
        } catch {}
      }
    };
  }, [currentProjectId]);

  // Effect to automatically synchronize and prompt admins with any previous or new pending users
  useEffect(() => {
    const isMaster = Boolean(
      currentUserObj?.role === 'admin' || 
      currentUserObj?.role === 'master_admin' || 
      currentUserObj?.role === 'ict_user_admin' ||
      currentUserObj?.role === 'cpm_admin' || 
      currentUserObj?.username === 'proj_1781786415663' ||
      (currentUserObj?.username && currentUserObj.username.toLowerCase().includes('ersido'))
    );
    const isDir = currentUserObj?.role === 'directorate_admin';
    const isPmo = currentUserObj?.role === 'pmo_admin';

    let pendingList: User[] = [];
    if (usersListState.length > 0) {
      if (isMaster) {
        pendingList = usersListState.filter(u => 
          u && 
          u.isPendingApproval && 
          !dismissedUsernamesRef.current.has(u.username.toLowerCase())
        );
      } else if (isDir) {
        pendingList = usersListState.filter(u => 
          u && 
          u.isPendingApproval && 
          (!u.assignedDirectorate || u.assignedDirectorate === currentUserObj?.assignedDirectorate) &&
          !dismissedUsernamesRef.current.has(u.username.toLowerCase())
        );
      } else if (isPmo) {
        pendingList = usersListState.filter(u => 
          u && 
          u.isPendingApproval && 
          (!u.assignedPmo || u.assignedPmo === currentUserObj?.assignedPmo) &&
          !dismissedUsernamesRef.current.has(u.username.toLowerCase())
        );
      }
    }

    // Sort so users with the newest sign-in requests or registrations appear first
    const sortedPending = [...pendingList].sort((a, b) => {
      const timeA = a.lastSignInApprovalRequestedAt ? new Date(a.lastSignInApprovalRequestedAt).getTime() : (a.registeredAt ? new Date(a.registeredAt).getTime() : 0);
      const timeB = b.lastSignInApprovalRequestedAt ? new Date(b.lastSignInApprovalRequestedAt).getTime() : (b.registeredAt ? new Date(b.registeredAt).getTime() : 0);
      return timeB - timeA;
    });

    setPendingUserPopups(prev => {
      if (
        prev.length === sortedPending.length && 
        prev.every((u, i) => 
          u.username === sortedPending[i]?.username && 
          u.role === sortedPending[i]?.role &&
          u.lastSignInApprovalRequestedAt === sortedPending[i]?.lastSignInApprovalRequestedAt &&
          u.requestLocation === sortedPending[i]?.requestLocation &&
          u.requestDeviceInfo === sortedPending[i]?.requestDeviceInfo
        )
      ) {
        return prev;
      }
      return sortedPending;
    });
  }, [currentUserObj?.role, currentUserObj?.assignedDirectorate, currentUserObj?.assignedPmo, usersListState, currentUserObj?.username]);

  // Helper to synchronize 'Total Todate Bill Summary' and 'Remaining' with series sums, and calculate G = F + E
  const syncProjectPayment = (rawProject: Project): Project => {
    const project = normalizeProject(rawProject);
    const isDB = project.contractType === 'DB';
    const tc = (project.series || []).reduce((sum, item) => sum + (item.contractAmt || 0), 0);
    const teVal = (project.series || []).reduce((sum, item) => sum + (item.execAmt || 0), 0);
    const ps = project.provisionalSum || 0;

    let er = 0;
    if (isDB) {
      er = tc;
    } else {
      const c_sub = tc - ps;
      const cont = c_sub * 0.10;
      er = tc + cont;
    }
    const vat = er * 0.15;
    const gt = er + vat; // G = F + E
    const updatedOrigAmount = gt / 1_000_000;

    let finalProject = { ...project, origAmount: updatedOrigAmount };

    if (project.payment) {
      let hasBillSummary = project.payment.some(p => p.item.trim().toLowerCase() === 'total todate bill summary');
      let hasRemaining = project.payment.some(p => p.item.trim().toLowerCase() === 'remaining');
      let hasPriceAdj = project.payment.some(p => p.item.trim().toLowerCase().includes('price adjustment'));
      let hasAdvanceRepayment = project.payment.some(p => p.item.trim().toLowerCase().includes('advance repayment'));
      let updatedPayment = [...project.payment];

      const origContractETB = (updatedOrigAmount || 1) * 1_000_000;
      const rate = project.usdExchangeRate !== undefined ? project.usdExchangeRate : 57.50;
      const cumBillSummary = (project.ipcTracker || []).reduce((sum, item) => {
        const totalGrossEtb = (item.grossBillEtb || 0) + (rate * (item.grossBillUsd || 0));
        return sum + totalGrossEtb;
      }, 0);
      const cumPriceAdj = (project.ipcTracker || []).reduce((sum, item) => {
        const totalPaEtb = (item.priceAdjustmentEtb || 0) + (rate * (item.priceAdjustmentUsd || 0));
        return sum + totalPaEtb;
      }, 0);
      const cumAdvanceRepayment = (project.ipcTracker || []).reduce((sum, item) => {
        return sum + (item.advanceRepaymentEtb || 0);
      }, 0);
      const cumRetention = (project.ipcTracker || []).reduce((sum, item) => {
        return sum + (item.retentionEtb || 0);
      }, 0);

      if (!hasBillSummary) {
        updatedPayment.push({ item: 'Total Todate Bill Summary', amount: teVal, percent: 0 });
      }
      if (!hasRemaining) {
        updatedPayment.push({ item: 'Remaining', amount: Math.max(0, origContractETB - cumBillSummary), percent: 0 });
      }
      if (!hasPriceAdj) {
        updatedPayment.push({ item: 'Price Adjustment', amount: 0, percent: 0 });
      }
      if (!hasAdvanceRepayment) {
        updatedPayment.push({ item: 'Advance Repayment', amount: 0, percent: 0 });
      }

      const syncedPayment = updatedPayment.map(p => {
        const itemLower = p.item.trim().toLowerCase();
        if (itemLower === 'total todate bill summary') {
          return {
            ...p,
            item: 'Total Todate Bill Summary',
            amount: cumBillSummary,
            percent: origContractETB > 0 ? (cumBillSummary / origContractETB) * 100 : 0
          };
        }
        if (itemLower === 'remaining') {
          const remAmt = Math.max(0, origContractETB - cumBillSummary);
          return {
            ...p,
            item: 'Remaining',
            amount: remAmt,
            percent: origContractETB > 0 ? (remAmt / origContractETB) * 100 : 0
          };
        }
        if (itemLower.includes('price adjustment')) {
          const orig = (updatedOrigAmount || 1) * 1_000_000;
          return {
            ...p,
            amount: cumPriceAdj,
            percent: orig > 0 ? (cumPriceAdj / orig) * 100 : 0
          };
        }
        if (itemLower.includes('advance repayment')) {
          const orig = (updatedOrigAmount || 1) * 1_000_000;
          return {
            ...p,
            amount: cumAdvanceRepayment,
            percent: orig > 0 ? (cumAdvanceRepayment / orig) * 100 : 0
          };
        }
        if (itemLower.includes('retention money')) {
          const orig = (updatedOrigAmount || 1) * 1_000_000;
          return {
            ...p,
            amount: cumRetention,
            percent: orig > 0 ? (cumRetention / orig) * 100 : 0
          };
        }
        return p;
      });
      finalProject.payment = syncedPayment;
    }

    // Keep project.physicalProgress and monthly cumulative live actual 100% in sync
    if (finalProject.monthly && finalProject.monthly.length > 0) {
      const currentMonthKey = resolveCurrentMonthKey(finalProject);
      const liveActual = getLiveActualValue(finalProject.monthly, currentMonthKey);
      if (liveActual !== null) {
        finalProject.physicalProgress = liveActual;
      }
    }

    return finalProject;
  };

  // On mount
  useEffect(() => {
    // Dark mode check
    if (localStorage.getItem('theme') === 'dark') {
      setDarkMode(true);
      document.documentElement.classList.add('dark');
    }
    
    // Load local database as immediate fallback
    let projList: Project[] = [];
    try {
      const s = localStorage.getItem('era_proj_v28');
      if (s) projList = JSON.parse(s).map((p: any) => normalizeProject(p));
    } catch {}

    if (projList.length === 0) {
      const dp = defaultProjectTemplate();
      projList = [dp];
    }

    // Ensure all elapsed history records across all projects are preserved
    const normalizedLocal = projList.map(p => {
      let history = Array.isArray(p.progressPlanHistory) ? p.progressPlanHistory : [];
      if (history.length === 0) {
        try {
          const b = localStorage.getItem(`era_hist_backup_${p.id}`);
          if (b) {
            const parsed = JSON.parse(b);
            if (Array.isArray(parsed) && parsed.length > 0) {
              history = parsed;
            }
          }
        } catch {}
      }
      return { ...p, progressPlanHistory: sortProgressPlanHistoryDescending(history) };
    }).map(syncProjectPayment);
    setProjects(normalizedLocal);

    // Dynamic asynchronous initialization from Cloud Databases (parallelized for zero delay)
    const initCloudDatabase = async () => {
      let hydratedLocal = normalizedLocal;
      // Always check IndexedDB for full media/projects (localStorage may have been compacted when multiple photos exceeded 5MB)
      try {
        const [idbProjsRaw, idbApprRaw] = await Promise.all([
          idbGetItem('era_proj_v28'),
          !localStorage.getItem('era_appr_v28') ? idbGetItem('era_appr_v28') : Promise.resolve(null),
        ]);
        if (idbProjsRaw) {
          const idbParsed = JSON.parse(idbProjsRaw);
          if (Array.isArray(idbParsed) && idbParsed.length > 0) {
            const idbNorm = idbParsed.map((p: any) => syncProjectPayment(normalizeProject(p)));
            const idbMap = new Map<string, Project>(idbNorm.map((p: Project) => [p.id, p]));
            const localWasCompacted = projList.some((p: any) => Boolean(p?.__mediaCompactedInIdb));
            if (!localStorage.getItem('era_proj_v28') || localWasCompacted) {
              hydratedLocal = idbNorm;
              setProjects(idbNorm);
            } else {
              // Merge richer images from IndexedDB if localStorage dropped compacted data URLs
              hydratedLocal = normalizedLocal.map(lp => {
                const idbProj = idbMap.get(lp.id);
                if (!idbProj) return lp;
                const lpImgs = Array.isArray(lp.images) ? lp.images.filter(Boolean) : [];
                const idbImgs = Array.isArray(idbProj.images) ? idbProj.images.filter(Boolean) : [];
                if (idbImgs.length > lpImgs.length) {
                  return { ...lp, images: idbImgs };
                }
                return lp;
              });
              setProjects(hydratedLocal);
            }
          }
        }
        if (idbApprRaw) {
          const idbAppr = JSON.parse(idbApprRaw);
          if (Array.isArray(idbAppr) && idbAppr.length > 0) {
            setPendingApprovals(idbAppr);
          }
        }
      } catch {}

      try {
        let shouldFetchAllUsers = false;
        try {
          const storedUserRaw = localStorage.getItem('era_current_user_obj');
          if (storedUserRaw) {
            const parsedUser = JSON.parse(storedUserRaw);
            const r = parsedUser?.role;
            const uname = String(parsedUser?.username || '');
            shouldFetchAllUsers = Boolean(
              r === 'admin' ||
              r === 'master_admin' ||
              r === 'cpm_admin' ||
              r === 'ict_user_admin' ||
              r === 'directorate_admin' ||
              r === 'pmo_admin' ||
              uname === 'proj_1781786415663' ||
              uname.toLowerCase().includes('ersido')
            );
          }
        } catch {}

        const [deletedIds, cloudData, cloudUsers, cloudApprovals, cloudConfig] = await Promise.all([
          safeFetchDeletedProjectIds(),
          safeFetchProjects(),
          shouldFetchAllUsers ? safeFetchUsers() : Promise.resolve(null),
          safeFetchApprovals(),
          safeFetchConfig()
        ]);

        const delSet = new Set(deletedIds || []);
        const cleanLocal = hydratedLocal.filter(p => !delSet.has(p.id));

        if (cloudData && cloudData.length > 0) {
          const normalizedCloud = cloudData.filter(p => !delSet.has(p.id)).map(p => {
            let history = Array.isArray(p.progressPlanHistory) ? p.progressPlanHistory : [];
            if (history.length === 0) {
              try {
                const b = localStorage.getItem(`era_hist_backup_${p.id}`);
                if (b) {
                  const parsed = JSON.parse(b);
                  if (Array.isArray(parsed) && parsed.length > 0) {
                    history = parsed;
                  }
                }
              } catch {}
            }
            return { ...p, progressPlanHistory: sortProgressPlanHistoryDescending(history) };
          }).map(syncProjectPayment);
          
          // Merge local and cloud projects ensuring conflict resolution with newer modification timestamp and zero history/image loss
          const merged = [...cleanLocal];
          normalizedCloud.forEach(cloudProj => {
            const idx = merged.findIndex(p => p.id === cloudProj.id);
            if (idx === -1) {
              merged.push(cloudProj);
            } else {
              const existing = merged[idx];
              const existingTime = existing.lastModifiedAt ? new Date(existing.lastModifiedAt).getTime() : 0;
              const cloudTime = cloudProj.lastModifiedAt ? new Date(cloudProj.lastModifiedAt).getTime() : 0;

              // Intelligent history preservation: union existing and cloud history records by ID so no saved record is ever lost
              const historyMap = new Map<string, any>();
              (existing.progressPlanHistory || []).forEach(h => { if (h?.id) historyMap.set(h.id, h); });
              (cloudProj.progressPlanHistory || []).forEach(h => { if (h?.id) historyMap.set(h.id, h); });
              const mergedHistory = sortProgressPlanHistoryDescending(Array.from(historyMap.values()));

              const existingImgs = Array.isArray(existing.images) ? existing.images.filter(Boolean) : [];
              const cloudImgs = Array.isArray(cloudProj.images) ? cloudProj.images.filter(Boolean) : [];
              const keepExistingImgs =
                ((cloudProj as any).__firestoreImagesTruncated || cloudTime === existingTime) &&
                existingImgs.length > cloudImgs.length;

              const base = cloudTime >= existingTime ? cloudProj : existing;
              merged[idx] = {
                ...base,
                ...(keepExistingImgs ? { images: existingImgs } : {}),
                progressPlanHistory: mergedHistory.length > 0 ? mergedHistory : sortProgressPlanHistoryDescending(base.progressPlanHistory || [])
              };
            }
          });

          const filteredMerged = merged.filter(p => !delSet.has(p.id));

          // Sync back local-only projects in the background without blocking UI
          const projectsToSyncBack = filteredMerged.filter(p => !normalizedCloud.some(cp => cp.id === p.id));
          if (projectsToSyncBack.length > 0) {
            setTimeout(() => {
              projectsToSyncBack.forEach(p => {
                safeSyncProject(p).catch(() => {});
              });
            }, 1500);
          }

          setProjects(filteredMerged);
          safeSetItem('era_proj_v28', JSON.stringify(filteredMerged));
        } else {
          setProjects(cleanLocal);
          safeSetItem('era_proj_v28', JSON.stringify(cleanLocal));
        }

        if (cloudUsers && cloudUsers.length > 0) {
          mergeAndApplyUsersRef.current(cloudUsers);
        }

        if (cloudApprovals && cloudApprovals.length > 0) {
          setPendingApprovals(cloudApprovals);
          safeSetItem('era_appr_v28', JSON.stringify(cloudApprovals));
        }

        if (cloudConfig) {
          if (cloudConfig.pmos && cloudConfig.pmos.length > 0) {
            setPmos(cloudConfig.pmos);
            safeSetItem('era_pmos_v1', JSON.stringify(cloudConfig.pmos));
          }
          if (cloudConfig.directorates && cloudConfig.directorates.length > 0) {
            setProgramDirectorates(cloudConfig.directorates);
            safeSetItem('era_directorates_v1', JSON.stringify(cloudConfig.directorates));
          }
        }
      } catch (err) {
        console.warn('Cloud database sync notice:', err);
      }
    };

    initCloudDatabase();

    try {
      const appr = localStorage.getItem('era_appr_v28');
      if (appr) setPendingApprovals(JSON.parse(appr));
    } catch {}

    // Simulated network peers
    const defaultPeers = ['Abebe_Mesele', 'Sileshi_Kassa', 'Hiwot_Abay'];
    setOnlinePeers(defaultPeers);
  }, []);

  // Automated 24-hour Daily Backup Trigger (admin-only & ref-based so it doesn't fire on every project update)
  useEffect(() => {
    const isBackupAdmin = Boolean(
      currentUserObj?.role === 'master_admin' ||
      currentUserObj?.role === 'admin' ||
      currentUserObj?.username === 'proj_1781786415663'
    );
    if (!isBackupAdmin) return undefined;
    const runCheck = () => {
      if (projectsRef.current && projectsRef.current.length > 0) {
        runAutomatedDailyBackupCheck(projectsRef.current);
      }
    };
    const initialTimer = setTimeout(runCheck, 5000);
    const backupInterval = setInterval(runCheck, 30 * 60 * 1000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(backupInterval);
    };
  }, [currentUserObj?.role, currentUserObj?.username]);



  // Update light/dark modes
  const handleToggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    if (next) {
      document.documentElement.classList.add('dark');
      safeSetItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      safeSetItem('theme', 'light');
    }
  };

  const handleLoginSuccess = (un: string, userObj: User) => {
    const userWithDevice = ensureUserSignInRecords(userObj);
    setCurrentUser(un);
    setCurrentUserObj(userWithDevice);
    safeSetSmallItem('era_current_user', un);
    safeSetSmallItem('era_current_user_obj', JSON.stringify(userWithDevice));
    safeSaveSingleUser(userWithDevice).catch(() => {});
    setCurrentPage('projects');
  };

  const handleSelectProject = (id: string, autoOpenApprovals: boolean = false, initialTab?: string) => {
    const isMasterAdmin = currentUserObj?.role === 'admin' || currentUserObj?.role === 'master_admin' || currentUserObj?.role === 'ict_user_admin' || currentUserObj?.role === 'cpm_admin' || currentUserObj?.username === 'proj_1781786415663';
    if (!isMasterAdmin) {
      const proj = projects.find(pr => pr.id === id);
      if (currentUserObj?.role === 'directorate_admin') {
        if ((proj?.programDirectorate || 'Southern') !== currentUserObj.assignedDirectorate) {
          alert('Access Denied: Not in your Directorate.');
          return;
        }
      } else if (currentUserObj?.role === 'pmo_admin') {
        if ((proj?.pmo || '') !== currentUserObj.assignedPmo) {
          alert('Access Denied: Not in your PMO.');
          return;
        }
      } else {
        const allowed = currentUserObj?.accessibleProjects || [];
        if (!allowed.includes(id)) {
          alert('Access Denied: You are not assigned to this project.');
          return;
        }
      }
    }
    setCurrentProjectId(id);
    const p = projects.find(pr => pr.id === id);
    if (p) {
      setCurrentProject(p);
      setShowProjectApprovalBanner(true);
      if (autoOpenApprovals) {
        setShowApprovals(true);
      }
      setCurrentPage('dashboard');
      if (initialTab) {
        setActiveTab(initialTab);
      } else if (currentUserObj && currentUserObj.assignedPages && Array.isArray(currentUserObj.assignedPages) && currentUserObj.assignedPages.length > 0 && !isMasterAdmin) {
        if (!currentUserObj.assignedPages.includes(activeTab)) {
          setActiveTab(currentUserObj.assignedPages[0]);
        }
      } else {
        setActiveTab('dash');
      }
    }
  };

  const handleAddNewProject = (
    customId?: string,
    customName?: string,
    customDir?: string,
    customPmo?: string,
    customRegionalState?: string | string[],
    customRegionalStateLengths?: Record<string, number>
  ) => {
    const isMasterAdmin = currentUserObj?.role === 'admin' || 
                          currentUserObj?.role === 'master_admin' || 
                          currentUserObj?.role === 'cpm_admin' ||
                          currentUserObj?.username === 'proj_1781786415663' ||
                          (currentUserObj?.username && currentUserObj.username.toLowerCase().includes('ersido'));
    const isDirAdmin = currentUserObj?.role === 'directorate_admin';
    const isPmoAdmin = currentUserObj?.role === 'pmo_admin';
    const isEditor = currentUserObj?.role === 'editor' || 
                     currentUserObj?.role === 'era_editor' || 
                     currentUserObj?.role === 'consultant_editor' || 
                     currentUserObj?.role === 'contractor_editor';

    if (isIctUserAdmin(currentUserObj)) {
      alert('Access Denied: ICT User Admin cannot create projects.');
      return;
    }
    if (!isMasterAdmin && !isDirAdmin && !isPmoAdmin && !isEditor) return;
    
    const np = blankProjectTemplate();
    if (customId) {
      np.id = customId.trim();
    }
    if (customName) {
      np.name = customName.trim();
    }

    if (isDirAdmin) {
      np.programDirectorate = currentUserObj.assignedDirectorate || customDir || 'Southern';
      if (customPmo) np.pmo = customPmo;
    } else if (isPmoAdmin) {
      np.pmo = currentUserObj.assignedPmo || customPmo || 'PMO 1';
      np.programDirectorate = currentUserObj.assignedDirectorate || customDir || 'Southern';
    } else if (customDir || customPmo) {
      if (customDir) np.programDirectorate = customDir;
      if (customPmo) np.pmo = customPmo;
    }

    if (customRegionalState) {
      if (Array.isArray(customRegionalState)) {
        np.regionalState = customRegionalState.length === 1 ? customRegionalState[0] : customRegionalState;
        np.regionalStates = customRegionalState;
      } else {
        np.regionalState = customRegionalState;
        np.regionalStates = [customRegionalState];
      }
    } else if (np.programDirectorate === 'Southern') {
      np.regionalState = 'Sidama';
      np.regionalStates = ['Sidama'];
    } else {
      np.regionalState = 'Oromia';
      np.regionalStates = ['Oromia'];
    }

    if (Array.isArray(np.regionalStates) && np.regionalStates.length >= 2 && customRegionalStateLengths) {
      const cleanedLens: Record<string, number> = {};
      let sumKm = 0;
      np.regionalStates.forEach((r) => {
        const val = customRegionalStateLengths[r];
        if (val !== undefined && val !== null && !Number.isNaN(Number(val)) && Number(val) >= 0) {
          cleanedLens[r] = Number(val);
          sumKm += Number(val);
        }
      });
      if (Object.keys(cleanedLens).length > 0) {
        np.regionalStateLengths = cleanedLens;
        if (sumKm > 0) np.lengthKm = Number(sumKm.toFixed(2));
      }
    }

    np.lastModifiedAt = new Date().toISOString();
    np.lastModifiedBy = currentUserObj.username;

    // Route to approvals if editor
    if (isEditor && !isMasterAdmin && !isDirAdmin && !isPmoAdmin) {
      const reason = prompt(
        '🔑 NEW PROJECT CREATION: SUBMISSION FOR APPROVAL REQUIRED\n\n' +
        'You are logged in with role "editor".\n' +
        'Under ERA project governance rules, any new road projects created by editors must be reviewed and approved by an Admin or Approver before taking effect.\n\n' +
        'Please specify a description or reference for this new project:',
        `Create project: ${customName || 'New Project'}`
      );
      if (reason === null) return; // cancelled

      try {
        const newReq: ApprovalRequest = {
          id: `req_${Date.now()}`,
          projectId: np.id,
          projectName: np.name,
          requestedBy: currentUserObj.username,
          requestedAt: new Date().toISOString(),
          section: reason || 'Create New Project',
          pageId: 'projects',
          status: 'pending',
          snapshotData: np,
        };

        const updatedList = [...pendingApprovals, newReq];
        setPendingApprovals(updatedList);
        safeSetItem('era_appr_v28', JSON.stringify(updatedList));
        safeSyncApprovals(updatedList).catch(err => {
          console.warn('Syncing approvals failed:', err);
        });

        alert(
          '🚀 PROJECT CREATION SUBMITTED FOR APPROVAL!\n\n' +
          'Your new project request has been logged and sent to the Approval Queue.\n' +
          'An Admin or Approver will authorize this road project before it is initialized.'
        );
      } catch (err) {
        console.error('Failed to submit approval request:', err);
        alert('Failed to submit approval request.');
      }
      return;
    }

    const syncedNp = syncProjectReportExclusionFlag(np);
    const updated = [...projects, syncedNp];
    setProjects(updated);
    safeSetItem('era_proj_v28', JSON.stringify(updated));

    // Sync to Cloud Databases in real-time
    safeSyncProject(syncedNp).catch(err => {
      console.warn('Project creation cloud sync fell back to local storage:', err);
    });
  };

  const handleDeleteProject = (id: string) => {
    if (isIctUserAdmin(currentUserObj)) {
      alert("Access Denied: ICT User Admin is not authorized to delete projects.");
      return;
    }
    const isAuthorizedAdmin = currentUserObj?.role === 'admin' || 
                              currentUserObj?.role === 'master_admin' || 
                              currentUserObj?.role === 'cpm_admin' ||
                              currentUserObj?.username === 'proj_1781786415663' ||
                              (currentUserObj?.username && currentUserObj.username.toLowerCase().includes('ersido'));

    const projToDelete = projects.find(p => p.id === id);
    if (!projToDelete) return;

    if (!isAuthorizedAdmin) {
      alert("Access Denied: Only CPM Admins and Master Admins are authorized to permanently delete projects.");
      return;
    }

    setProjectToDeletePending(projToDelete);
  };

  const handleConfirmExecuteDeleteProject = (id: string) => {
    if (isIctUserAdmin(currentUserObj)) {
      setProjectToDeletePending(null);
      alert("Access Denied: ICT User Admin is not authorized to delete projects.");
      return;
    }
    const projToDelete = projects.find(p => p.id === id);
    if (!projToDelete) return;

    // Record deleted ID and filter from offline queue so sync daemon doesn't push it back
    try {
      const delStr = localStorage.getItem('era_deleted_project_ids') || '[]';
      const deletedIds: string[] = JSON.parse(delStr);
      if (!deletedIds.includes(id)) {
        deletedIds.push(id);
        safeSetSmallItem('era_deleted_project_ids', JSON.stringify(deletedIds));
      }

      const queueStr = localStorage.getItem('era_offline_sync_queue') || '[]';
      const queue: Project[] = JSON.parse(queueStr);
      const filteredQueue = queue.filter(p => p.id !== id);
      safeSetItem('era_offline_sync_queue', JSON.stringify(filteredQueue));
    } catch (err) {
      console.warn('Failed to filter offline sync queue on delete:', err);
    }

    const updatedProjects = projects.filter(p => p.id !== id);
    setProjects(updatedProjects);
    safeSetItem('era_proj_v28', JSON.stringify(updatedProjects));

    // Clean up any pending approvals referencing this deleted project
    setPendingApprovals(prev => {
      const filtered = prev.filter(a => a.projectId !== id);
      safeSetItem('era_appr_v28', JSON.stringify(filtered));
      return filtered;
    });

    // Clean up any user assignments for this project (sync only affected users)
    const affectedUsers: User[] = [];
    const cleanedUsers = usersListState.map(u => {
      if (u.accessibleProjects && u.accessibleProjects.includes(id)) {
        const nextUser = {
          ...u,
          accessibleProjects: u.accessibleProjects.filter((pid: string) => pid !== id)
        };
        affectedUsers.push(nextUser);
        return nextUser;
      }
      return u;
    });
    if (affectedUsers.length > 0) {
      setUsersListState(cleanedUsers);
      scheduleDebouncedSetItem('era_users_v28', () => JSON.stringify(cleanedUsers), 500);
      safeSyncUsers(affectedUsers).catch(() => {});
    }

    safeDeleteProject(id, projToDelete.name, currentUserObj?.fullName || currentUserObj?.username).catch(err => {
      console.warn('Cloud delete project warning:', err);
    });

    if (currentProjectId === id) {
      setCurrentProjectId(null);
      setCurrentProject(null);
      setCurrentPage('projects');
      localStorage.removeItem('era_current_project_id');
    }

    setProjectToDeletePending(null);
    alert(`Project "${projToDelete.name}" (ID: ${id}) has been permanently deleted from the system.`);
  };

  const handleUpdateProjectStatus = (id: string, newStatus: ProjectLifecycleStatus) => {
    const targetProject = projects.find(p => p.id === id);
    if (!targetProject) return;

    const isCurrentClosed = isProjectClosed(targetProject.status);
    const isMaster = isMasterAdminOnly(currentUserObj);
    const isDirAdmin = currentUserObj?.role === 'directorate_admin' && (
      !currentUserObj.assignedDirectorate || 
      (targetProject.programDirectorate || 'Southern') === currentUserObj.assignedDirectorate
    );

    // Rule 1: Once a project is changed to closed status, it can ONLY be changed back by Master Admin only
    if (isCurrentClosed) {
      if (!isMaster) {
        alert(
          `🔒 ACCESS RESTRICTED: CLOSED PROJECT LIFECYCLE\n\n` +
          `This project is currently closed ("${targetProject.status}").\n\n` +
          `Once a project lifecycle is changed to closed status, it can ONLY be changed back or reopened by Master Admin only.\n\n` +
          `Please contact a Master Administrator to reopen or restore this project.`
        );
        return;
      }
    } else {
      // Rule 2: Active project lifecycle status can ONLY be changed by Directorate Admin (or Master Admin as root governance)
      if (!isDirAdmin && !isMaster) {
        alert(
          `🔒 ACCESS RESTRICTED: DIRECTORATE ADMIN PRIVILEGE ONLY\n\n` +
          `The project lifecycle status can only be changed by Directorate Admin.\n\n` +
          `Your current account role (${currentUserObj?.role || 'Guest'}) does not have permission to modify project lifecycle status.`
        );
        return;
      }
    }

    const isNowClosed = isProjectClosed(newStatus);

    const updatedList = projects.map(p => {
      if (p.id === id) {
        const isNowCompleted = newStatus === 'Completed' || newStatus === 'Completed and Closed';
        const wasCompleted = p.status === 'Completed' || p.status === 'Completed and Closed';
        const compDate = (isNowCompleted && !wasCompleted) 
          ? (p.completionDate || new Date().toISOString().split('T')[0]) 
          : (p.completionDate || (isNowCompleted ? new Date().toISOString().split('T')[0] : undefined));

        let lastModifiedSec = `Project Status updated to ${newStatus}`;
        if (isNowClosed && !isCurrentClosed) {
          lastModifiedSec = `Project lifecycle changed to ${newStatus} (Sent to Archive Repository)`;
        } else if (!isNowClosed && isCurrentClosed) {
          lastModifiedSec = `Project lifecycle reopened to ${newStatus} (Restored to Active Portfolio)`;
        }

        return {
          ...p,
          status: newStatus,
          excludeFromReports: isNowClosed,
          completionDate: compDate,
          dlpStartDate: p.dlpStartDate || compDate,
          dlpDays: typeof p.dlpDays === 'number' ? p.dlpDays : 365,
          archivedAt: isNowClosed ? (p.archivedAt || new Date().toISOString()) : undefined,
          archivedBy: isNowClosed ? (p.archivedBy || currentUserObj?.username || 'Administrator') : undefined,
          lastModifiedBy: currentUserObj?.username || 'Administrator',
          lastModifiedAt: new Date().toISOString(),
          lastModifiedSection: lastModifiedSec
        };
      }
      return p;
    });

    setProjects(updatedList);
    safeSetItem('era_proj_v28', JSON.stringify(updatedList));

    const updatedProj = updatedList.find(p => p.id === id);
    if (updatedProj) {
      safeSyncProject(updatedProj).catch(err => console.warn('Status sync warning:', err));
      if (currentProjectId === id) {
        setCurrentProject(updatedProj);
      }
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setCurrentUserObj(null);
    dismissedUsernamesRef.current.clear();
    setPendingUserPopups([]);
    localStorage.removeItem('era_current_user');
    localStorage.removeItem('era_current_user_obj');
    localStorage.removeItem('era_current_page');
    localStorage.removeItem('era_active_tab');
    localStorage.removeItem('era_current_project_id');
    setCurrentPage('login');
  };

  // General atomic updates to active project
  const handleProjectUpdate = (fields: Partial<Project>, sectionName: string = 'Project Update') => {
    if (!currentProject || !currentUserObj) return;
    const isAiChatUpdate = fields.aiChatHistory !== undefined || sectionName.includes('AI Chat');

    if (currentUserObj.role === 'viewer' && currentUserObj.username !== 'proj_1781786415663' && !isAiChatUpdate) {
      alert('🔒 READ-ONLY: Viewer accounts cannot modify project data.');
      return;
    }

    // 1. Check if project lifecycle is Closed (Completed & Closed or Terminated & Closed) (data entry freeze)
    if (isProjectClosed(currentProject.status) && fields.status === undefined && !isAiChatUpdate) {
      const isTerminated = currentProject.status === 'Terminated and Closed' || currentProject.status === 'Terminated';
      alert(
        `🔒 PROJECT LIFE CYCLE ${isTerminated ? 'TERMINATED' : 'COMPLETED'} & CLOSED\n\n` +
        `This project lifecycle is officially ${isTerminated ? 'Terminated and Closed' : 'Completed and Closed'}. All data entry, physical accomplishments, financial claims, and work program records are permanently frozen in Read-Only Mode.\n\n` +
        'Modifications are disabled to maintain data integrity and audit closure.'
      );
      return;
    }

    // 1b. ICT User Admin strict data-read-only gate:
    //     Allows ONLY pure unlock operations (preserving all underlying data untouched).
    let effectiveFields: Partial<Project> = fields;
    let isIctUnlockOnlyOperation = false;
    if (isIctUserAdmin(currentUserObj)) {
      const unlockPatch: Partial<Project> = {};
      let hasUnlockAction = false;

      // Project Information unlock
      if (fields.isProjectInfoLocked === false && currentProject.isProjectInfoLocked) {
        unlockPatch.isProjectInfoLocked = false;
        unlockPatch.projectInfoLockedBy = undefined;
        unlockPatch.projectInfoLockedAt = undefined;
        unlockPatch.projectInfoLockedRole = undefined;
        hasUnlockAction = true;
      }

      // Monthly Cumulative Plans unlock
      if (fields.isMonthlyPlansLocked === false && currentProject.isMonthlyPlansLocked) {
        unlockPatch.isMonthlyPlansLocked = false;
        unlockPatch.monthlyPlansApprovedByDirectorate = false;
        unlockPatch.monthlyPlansApprovedBy = undefined;
        unlockPatch.monthlyPlansApprovedAt = undefined;
        unlockPatch.monthlyPlansLockedBy = undefined;
        unlockPatch.monthlyPlansLockedAt = undefined;
        unlockPatch.monthlyPlansUnlockedBy = fields.monthlyPlansUnlockedBy || currentUserObj.fullName || currentUserObj.username;
        unlockPatch.monthlyPlansUnlockedAt = fields.monthlyPlansUnlockedAt || new Date().toISOString();
        hasUnlockAction = true;
      }

      // EFY Plan Year unlock (preserve all existing numeric plan arrays)
      if (fields.efyPlans !== undefined && currentProject.efyPlans) {
        const nextEfy: NonNullable<Project['efyPlans']> = { ...currentProject.efyPlans };
        let unlockedAnyYear = false;
        for (const yrKey of Object.keys(fields.efyPlans)) {
          const prevYr = currentProject.efyPlans[yrKey];
          const nextYr = fields.efyPlans[yrKey];
          if (prevYr?.isLocked && nextYr && !nextYr.isLocked) {
            nextEfy[yrKey] = {
              ...prevYr,
              isLocked: false,
              approvedByDirectorate: false,
              approvedBy: undefined,
              approvedAt: undefined,
              lockedBy: undefined,
              lockedAt: undefined,
              unlockedBy: nextYr.unlockedBy || currentUserObj.fullName || currentUserObj.username,
              unlockedAt: nextYr.unlockedAt || new Date().toISOString()
            };
            unlockedAnyYear = true;
          }
        }
        if (unlockedAnyYear) {
          unlockPatch.efyPlans = nextEfy;
          hasUnlockAction = true;
        }
      }

      // Logistics / Material Production Monthly Record unlock (preserve all quantities)
      if (fields.monthlyResourceRecords !== undefined && currentProject.monthlyResourceRecords) {
        const nextById = new Map(fields.monthlyResourceRecords.map(r => [r.id, r]));
        let unlockedAnyRecord = false;
        const nextRecords = currentProject.monthlyResourceRecords.map(prevRec => {
          const reqRec = nextById.get(prevRec.id);
          if (prevRec.isLocked && reqRec && !reqRec.isLocked) {
            unlockedAnyRecord = true;
            return {
              ...prevRec,
              status: 'Draft' as const,
              isLocked: false,
              approvedByDirectorate: false,
              approvedBy: undefined,
              approvedAt: undefined,
              lockedBy: undefined,
              lockedAt: undefined,
              unlockedBy: reqRec.unlockedBy || currentUserObj.fullName || currentUserObj.username,
              unlockedAt: reqRec.unlockedAt || new Date().toISOString()
            };
          }
          return prevRec;
        });
        if (unlockedAnyRecord) {
          unlockPatch.monthlyResourceRecords = nextRecords;
          hasUnlockAction = true;
        }
      }

      // Supervision Consultant Contract Amount unlock (preserve all fees, rates, personnel & USD settings)
      const prevContractLocked = Boolean(
        currentProject.isAmountLocked ||
          currentProject.supervisionConsultant?.isContractLocked ||
          currentProject.supervisionConsultant?.contractAmountSchedule?.condition1?.isLocked
      );
      const requestsContractUnlock =
        fields.isAmountLocked === false ||
        fields.supervisionConsultant?.isContractLocked === false ||
        fields.supervisionConsultant?.contractAmountSchedule?.condition1?.isLocked === false;
      if (prevContractLocked && requestsContractUnlock) {
        unlockPatch.isAmountLocked = false;
        if (currentProject.supervisionConsultant) {
          const prevC1 = currentProject.supervisionConsultant.contractAmountSchedule?.condition1;
          unlockPatch.supervisionConsultant = {
            ...currentProject.supervisionConsultant,
            isContractLocked: false,
            ...(prevC1
              ? {
                  contractAmountSchedule: {
                    ...currentProject.supervisionConsultant.contractAmountSchedule,
                    condition1: {
                      ...prevC1,
                      isLocked: false,
                      validatedAt: undefined,
                      validatedBy: undefined
                    }
                  }
                }
              : {})
          };
        }
        hasUnlockAction = true;
      }

      // Contractor KPI Monthly Evaluation unlock (preserve items & scores)
      if (fields.kpiMonthlyRecords !== undefined && currentProject.kpiMonthlyRecords) {
        const nextKpi = { ...currentProject.kpiMonthlyRecords };
        let unlockedAnyKpi = false;
        for (const mKey of Object.keys(fields.kpiMonthlyRecords)) {
          const prevRec = currentProject.kpiMonthlyRecords[mKey];
          const reqRec = fields.kpiMonthlyRecords[mKey];
          if (prevRec && (prevRec.isLocked || prevRec.approvedByDirectorate) && reqRec && !reqRec.isLocked && reqRec.unlockedOverride) {
            nextKpi[mKey] = {
              ...prevRec,
              isLocked: false,
              approvedByDirectorate: false,
              unlockedOverride: true,
              unlockedBy: reqRec.unlockedBy || currentUserObj.fullName || currentUserObj.username,
              unlockedAt: reqRec.unlockedAt || new Date().toISOString()
            };
            unlockedAnyKpi = true;
          }
        }
        if (unlockedAnyKpi) {
          unlockPatch.kpiMonthlyRecords = nextKpi;
          hasUnlockAction = true;
        }
      }

      // Consultant Monthly Evaluation unlock (preserve scores & detailed evaluations)
      if (fields.supervisionConsultant?.monthlyEvaluations && currentProject.supervisionConsultant?.monthlyEvaluations) {
        const prevEvals = currentProject.supervisionConsultant.monthlyEvaluations;
        const reqEvals = fields.supervisionConsultant.monthlyEvaluations;
        const nextEvals = { ...prevEvals };
        let unlockedAnyEval = false;
        for (const mKey of Object.keys(reqEvals)) {
          const prevRec = prevEvals[mKey];
          const reqRec = reqEvals[mKey];
          if (prevRec && (prevRec.isLocked || prevRec.approvedByDirectorate) && reqRec && !reqRec.isLocked && reqRec.unlockedOverride) {
            nextEvals[mKey] = {
              ...prevRec,
              isLocked: false,
              approvedByDirectorate: false,
              unlockedOverride: true,
              unlockedBy: reqRec.unlockedBy || currentUserObj.fullName || currentUserObj.username,
              unlockedAt: reqRec.unlockedAt || new Date().toISOString()
            };
            unlockedAnyEval = true;
          }
        }
        if (unlockedAnyEval) {
          unlockPatch.supervisionConsultant = {
            ...(unlockPatch.supervisionConsultant || currentProject.supervisionConsultant),
            monthlyEvaluations: nextEvals
          };
          hasUnlockAction = true;
        }
      }
      if (fields.monthlyGradingRecords && currentProject.monthlyGradingRecords) {
        const reqById = new Map(fields.monthlyGradingRecords.map(r => [r.id, r]));
        const reqByMonth = new Map(fields.monthlyGradingRecords.map(r => [r.month, r]));
        let unlockedAnyGrading = false;
        const nextGrading = currentProject.monthlyGradingRecords.map(prevRec => {
          const reqRec = reqById.get(prevRec.id) || reqByMonth.get(prevRec.month);
          if (prevRec && (prevRec.isLocked || prevRec.approvedByDirectorate) && reqRec && !reqRec.isLocked && reqRec.unlockedOverride) {
            unlockedAnyGrading = true;
            return {
              ...prevRec,
              status: 'Provisional' as const,
              isLocked: false,
              approvedByDirectorate: false,
              unlockedOverride: true,
              unlockedBy: reqRec.unlockedBy || currentUserObj.fullName || currentUserObj.username,
              unlockedAt: reqRec.unlockedAt || new Date().toISOString()
            };
          }
          return prevRec;
        });
        if (unlockedAnyGrading) {
          unlockPatch.monthlyGradingRecords = nextGrading;
          hasUnlockAction = true;
        }
      }

      if (!hasUnlockAction) {
        alert(
          '🔒 ICT USER ADMIN (READ-ONLY FOR DATA)\n\n' +
          'ICT User Admin has full user administration and unlock authority, but cannot edit project or page data.'
        );
        return;
      }

      effectiveFields = unlockPatch;
      isIctUnlockOnlyOperation = true;
    }

    // 2. Check if user is assigned editing permission for this page by the Admin
    const isProjectInfoSection = sectionName.includes('Project Information') || sectionName.includes('Contract Specifications') || isAiChatUpdate;
    const isDailySyncUpdate = effectiveFields.dailyActivities !== undefined || effectiveFields.dailySiteLogs !== undefined;
    const permissionTargetPage = isDailySyncUpdate ? 'dailyActivities' : activeTab;
    if (!isIctUnlockOnlyOperation && !isProjectInfoSection && !canUserEditPage(currentUserObj, permissionTargetPage)) {
      alert(
        `🔒 PAGE EDITING ACCESS RESTRICTED\n\n` +
        `Your System Administrator has not assigned you editing permission for page "${permissionTargetPage}".\n` +
        `Please request your Administrator to assign editing access for this page.`
      );
      return;
    }

    fields = effectiveFields;

    // 2b. Monthly Cumulative S-Curve Plans Lock Governance (Approve & Lock: Directorate Admin ONLY; Unlock: Master Admin or ICT User Admin)
    if (fields.isMonthlyPlansLocked !== undefined && fields.isMonthlyPlansLocked !== Boolean(currentProject.isMonthlyPlansLocked)) {
      if (fields.isMonthlyPlansLocked && !isStrictDirectorateAdmin(currentUserObj)) {
        alert('Unauthorized: Approving and locking Monthly Cumulative Plans is restricted exclusively to Directorate Admin.');
        return;
      }
      if (!fields.isMonthlyPlansLocked && !canUnlockLocks(currentUserObj)) {
        alert('Unauthorized: Monthly Cumulative Plans are approved and locked by Directorate Admin. Only Master Admin or ICT User Admin is authorized to unlock them.');
        return;
      }
    }
    if (currentProject.isMonthlyPlansLocked && fields.monthly !== undefined && fields.isMonthlyPlansLocked !== false) {
      alert('🔒 MONTHLY CUMULATIVE PLANS LOCKED\n\nMonthly Cumulative Plans are approved and locked by Directorate Admin. Only Master Admin or ICT User Admin is authorized to unlock them.');
      return;
    }

    // 2c. EFY Plan Year Lock Governance (Approve & Lock: Directorate Admin ONLY; Unlock: Master Admin ONLY)
    let guardedEfyPlans = fields.efyPlans;
    if (fields.efyPlans !== undefined) {
      const nextEfyCopy: typeof fields.efyPlans = { ...fields.efyPlans };
      const allYrKeys = new Set([
        ...Object.keys(currentProject.efyPlans || {}),
        ...Object.keys(fields.efyPlans || {})
      ]);
      for (const yrKey of allYrKeys) {
        const prevYr = currentProject.efyPlans?.[yrKey];
        const nextYr = fields.efyPlans?.[yrKey];
        const wasLocked = Boolean(prevYr?.isLocked);
        const willLock = Boolean(nextYr?.isLocked);
        if (!wasLocked && willLock && !isStrictDirectorateAdmin(currentUserObj)) {
          alert(`Unauthorized: Approving and locking ${yrKey} EFY Plan is restricted exclusively to Directorate Admin.`);
          return;
        }
        if (wasLocked && !willLock && !canUnlockLocks(currentUserObj)) {
          alert(`Unauthorized: ${yrKey} EFY Plan is approved and locked by Directorate Admin. Only Master Admin or ICT User Admin is authorized to unlock it.`);
          return;
        }
        // Preserve already-locked EFY year schedule untouched if another action touched efyPlans
        if (wasLocked && willLock && prevYr) {
          nextEfyCopy[yrKey] = prevYr;
        }
      }
      guardedEfyPlans = nextEfyCopy;
    }

    // 2d. Logistics, Material Production & Supply Monthly Record Lock Governance
    //     Approve & Lock: Directorate Admin ONLY; Revert Lock / Unlock to Edit Format: Master Admin ONLY
    let guardedMonthlyResourceRecords = fields.monthlyResourceRecords;
    if (fields.monthlyResourceRecords !== undefined) {
      const prevRecords: MonthlyResourceRecord[] = currentProject.monthlyResourceRecords || [];
      const prevById = new Map<string, MonthlyResourceRecord>(prevRecords.map(r => [r.id, r]));
      const nextById = new Map<string, MonthlyResourceRecord>(fields.monthlyResourceRecords.map(r => [r.id, r]));

      for (const prevRec of prevRecords) {
        if (prevRec.isLocked && !nextById.has(prevRec.id)) {
          alert(`🔒 MONTHLY LOGISTICS RECORD LOCKED\n\n${prevRec.monthName || prevRec.month} is approved and locked by Directorate Admin. Only Master Admin can revert the lock before modifying or removing records.`);
          return;
        }
      }

      const sanitizedNextRecords: MonthlyResourceRecord[] = [];
      for (const nextRec of fields.monthlyResourceRecords) {
        const prevRec = prevById.get(nextRec.id);
        const wasLocked = Boolean(prevRec?.isLocked);
        const willLock = Boolean(nextRec.isLocked);

        if (!wasLocked && willLock && !isStrictDirectorateAdmin(currentUserObj)) {
          alert(`Unauthorized: Approving and locking ${nextRec.monthName || nextRec.month} Logistics data is restricted exclusively to Directorate Admin.`);
          return;
        }
        if (wasLocked && !willLock && !canUnlockLocks(currentUserObj)) {
          alert(`Unauthorized: ${nextRec.monthName || nextRec.month} Logistics data is approved and locked by Directorate Admin. Only Master Admin or ICT User Admin is authorized to revert the lock to edit format.`);
          return;
        }

        if (wasLocked && willLock && prevRec) {
          sanitizedNextRecords.push(prevRec);
        } else {
          sanitizedNextRecords.push(nextRec);
        }
      }
      guardedMonthlyResourceRecords = sanitizedNextRecords;
    }

    const updatedProject = {
      ...currentProject,
      ...fields,
      ...(guardedEfyPlans !== undefined ? { efyPlans: guardedEfyPlans } : {}),
      ...(guardedMonthlyResourceRecords !== undefined
        ? {
            monthlyResourceRecords: guardedMonthlyResourceRecords,
            ...(fields.resourceMobilization !== undefined && guardedMonthlyResourceRecords[0]?.isLocked
              ? { resourceMobilization: guardedMonthlyResourceRecords[0].resourceMobilization }
              : {}),
            ...(fields.materialProduction !== undefined && guardedMonthlyResourceRecords[0]?.isLocked
              ? { materialProduction: guardedMonthlyResourceRecords[0].materialProduction }
              : {}),
          }
        : {}),
      lastModifiedBy: currentUserObj.username,
      lastModifiedAt: new Date().toISOString(),
      lastModifiedSection: sectionName
    };

    // Safeguard: Ensure ELAPSED MONTHS & EFY HISTORY is never unintentionally lost
    if (fields.progressPlanHistory === undefined) {
      if (!updatedProject.progressPlanHistory || updatedProject.progressPlanHistory.length === 0) {
        const inList = projects.find(p => p.id === currentProject.id);
        if (inList?.progressPlanHistory && inList.progressPlanHistory.length > 0) {
          updatedProject.progressPlanHistory = inList.progressPlanHistory;
        } else {
          try {
            const b = localStorage.getItem(`era_hist_backup_${currentProject.id}`);
            if (b) {
              const parsed = JSON.parse(b);
              if (Array.isArray(parsed) && parsed.length > 0) {
                updatedProject.progressPlanHistory = parsed;
              }
            }
          } catch {}
        }
      }
    } else if (Array.isArray(fields.progressPlanHistory) && fields.progressPlanHistory.length > 0) {
      const sortedFieldsHistory = sortProgressPlanHistoryDescending(fields.progressPlanHistory);
      updatedProject.progressPlanHistory = sortedFieldsHistory;
      try {
        localStorage.setItem(`era_hist_backup_${currentProject.id}`, JSON.stringify(sortedFieldsHistory));
        // Persist to multi-tier persistent storage (Disk, Firestore, and IndexedDB)
        syncProgressPlanHistoryToPersistentStorage(currentProject.id, currentProject.name, sortedFieldsHistory);
      } catch {}
    } else if (Array.isArray(fields.progressPlanHistory) && fields.progressPlanHistory.length === 0) {
      // Explicit deletion by authorized admin
      try {
        localStorage.removeItem(`era_hist_backup_${currentProject.id}`);
      } catch {}
    }

    // 0. Automatic bidirectional link: Supervising Consultant on Project Information & Supervision Agreement Consulting Firm
    if (fields.consultant !== undefined || fields.supervisionConsultant !== undefined) {
      const firmFromSc = fields.supervisionConsultant?.firmName !== undefined ? fields.supervisionConsultant.firmName.trim() : undefined;
      const firmFromConsultant = fields.consultant !== undefined ? fields.consultant.trim() : undefined;
      const resolvedFirm = firmFromSc !== undefined 
        ? firmFromSc 
        : (firmFromConsultant !== undefined ? firmFromConsultant : (currentProject.supervisionConsultant?.firmName || currentProject.consultant || ''));

      updatedProject.consultant = resolvedFirm;
      updatedProject.supervisionConsultant = {
        ...(currentProject.supervisionConsultant || {}),
        ...(fields.supervisionConsultant || {}),
        firmName: resolvedFirm
      } as SupervisionConsultantInfo;
    }

    // 0b. Automatic bidirectional link & lock governance: Currency Remuneration (USD ON/OFF)
    //     Keeps Project Information, Financial Data, and Supervision Consultant synchronized.
    const prevResolvedUsd = currentProject.enableUsdPayments !== undefined
      ? Boolean(currentProject.enableUsdPayments)
      : Boolean(currentProject.supervisionConsultant?.enableUsdPayments);
    const hasRootUsdField = fields.enableUsdPayments !== undefined;
    const hasScUsdField = fields.supervisionConsultant?.enableUsdPayments !== undefined;

    if (hasRootUsdField || hasScUsdField) {
      const requestedUsd = hasRootUsdField
        ? Boolean(fields.enableUsdPayments)
        : Boolean(fields.supervisionConsultant?.enableUsdPayments);
      const isContractAmountLocked = Boolean(
        currentProject.isAmountLocked ||
          currentProject.supervisionConsultant?.isContractLocked ||
          currentProject.supervisionConsultant?.contractAmountSchedule?.condition1?.isLocked
      );
      const isProjectInfoLockedNow = Boolean(currentProject.isProjectInfoLocked);
      const isMasterEditingProjectInfo = isProjectInfoSection && isMasterAdminOnly(currentUserObj);
      const isCurrencyChangeBlocked =
        requestedUsd !== prevResolvedUsd &&
        (isContractAmountLocked || (isProjectInfoLockedNow && !isMasterEditingProjectInfo));

      if (isCurrencyChangeBlocked) {
        const lowerSection = sectionName.toLowerCase();
        const isExplicitCurrencySwitch =
          lowerSection.includes('currency mode') ||
          lowerSection.includes('usd foreign currency');
        if (isExplicitCurrencySwitch) {
          alert(
            isProjectInfoLockedNow
              ? '🔒 CURRENCY REMUNERATION LOCKED\n\nProject Information is validated and locked. Currency ON/OFF cannot be changed on the Financial Data page until Project Information is unlocked by Master Admin or ICT User Admin.'
              : '🔒 CURRENCY REMUNERATION LOCKED\n\nContract amount is locked. Currency ON/OFF cannot be changed until the contract is unlocked.'
          );
          return;
        }
        updatedProject.enableUsdPayments = prevResolvedUsd;
        if (updatedProject.supervisionConsultant) {
          updatedProject.supervisionConsultant = {
            ...updatedProject.supervisionConsultant,
            enableUsdPayments: prevResolvedUsd
          } as SupervisionConsultantInfo;
        }
      } else {
        updatedProject.enableUsdPayments = requestedUsd;
        if (updatedProject.supervisionConsultant) {
          updatedProject.supervisionConsultant = {
            ...updatedProject.supervisionConsultant,
            enableUsdPayments: requestedUsd
          } as SupervisionConsultantInfo;
        }
      }
    }

    // 0c. Preserve USD exchange rate when Project Information or contract amount is locked
    if (
      fields.usdExchangeRate !== undefined &&
      fields.usdExchangeRate !== currentProject.usdExchangeRate &&
      (Boolean(currentProject.isProjectInfoLocked && !(isProjectInfoSection && isMasterAdminOnly(currentUserObj))) ||
        Boolean(
          currentProject.isAmountLocked ||
            currentProject.supervisionConsultant?.isContractLocked ||
            currentProject.supervisionConsultant?.contractAmountSchedule?.condition1?.isLocked
        ))
    ) {
      updatedProject.usdExchangeRate = currentProject.usdExchangeRate;
    }

    // 1. S-Curve & Overall Physical Progress automatic bidirectional integration
    if (fields.monthly !== undefined) {
      // Keep overall physicalProgress synchronized with the exact live Actual value in the monthly table
      const currentMonthKey = resolveCurrentMonthKey(currentProject);
      const ensuredMonthly = ensureLiveRowForActual(fields.monthly, currentMonthKey, undefined, currentProject.status);
      updatedProject.monthly = ensuredMonthly;
      const liveActual = getLiveActualValue(ensuredMonthly, currentMonthKey);
      if (liveActual !== null) {
        updatedProject.physicalProgress = liveActual;
      } else if (fields.physicalProgress !== undefined) {
        updatedProject.physicalProgress = fields.physicalProgress;
      }
    } else if (fields.physicalProgress !== undefined) {
      if (!currentProject.isMonthlyPlansLocked) {
        const syncResult = updateMonthlyWithProgress(currentProject, fields.physicalProgress);
        if (syncResult.error) {
          alert(`Progress Update Validation Notice:\n\n${syncResult.error}`);
          return;
        }
        updatedProject.monthly = syncResult.updatedMonthly;
      }
      updatedProject.physicalProgress = fields.physicalProgress;
    }

    // 2. Linear Diagram vs Quantities bidirectional dynamic alignment (Subgrade, Capping, Sub-base, Base-Course, and Asphalt Concrete)
    const alignedUpdates = syncProjectQuantitiesAndLinear(currentProject, fields);
    Object.assign(updatedProject, alignedUpdates);

    // 3. Keep 'Total Todate Bill Summary' and 'Remaining' in payment synced with 'te' and series contract sum, and auto-calculate Original Cost Sum G = F + E
    const isDB = updatedProject.contractType === 'DB';
    const tc = (updatedProject.series || []).reduce((sum, item) => sum + (item.contractAmt || 0), 0);
    const teVal = (updatedProject.series || []).reduce((sum, item) => sum + (item.execAmt || 0), 0);
    const ps = updatedProject.provisionalSum || 0;

    let er = 0;
    if (isDB) {
      er = tc;
    } else {
      const c_sub = tc - ps;
      const cont = c_sub * 0.10;
      er = tc + cont;
    }
    const vat = er * 0.15;
    const gt = er + vat; // G = F + E

    // Automatically set origAmount to gt / 1_000_000 (Grand Original Contract Total in Million Birr)
    updatedProject.origAmount = gt / 1_000_000;

    if (updatedProject.payment) {
      let hasBillSummary = updatedProject.payment.some(p => p.item.trim().toLowerCase() === 'total todate bill summary');
      let hasRemaining = updatedProject.payment.some(p => p.item.trim().toLowerCase() === 'remaining');
      let hasPriceAdj = updatedProject.payment.some(p => p.item.trim().toLowerCase().includes('price adjustment'));
      let hasAdvanceRepayment = updatedProject.payment.some(p => p.item.trim().toLowerCase().includes('advance repayment'));
      let hasRetentionMoney = updatedProject.payment.some(p => p.item.trim().toLowerCase().includes('retention money'));
      let updatedPayment = [...updatedProject.payment];

      const origContractETB = (updatedProject.origAmount || 1) * 1_000_000;
      const rate = updatedProject.usdExchangeRate !== undefined ? updatedProject.usdExchangeRate : 57.50;
      const cumBillSummary = (updatedProject.ipcTracker || []).reduce((sum, item) => {
        const totalGrossEtb = (item.grossBillEtb || 0) + (rate * (item.grossBillUsd || 0));
        return sum + totalGrossEtb;
      }, 0);
      const cumPriceAdj = (updatedProject.ipcTracker || []).reduce((sum, item) => {
        const totalPaEtb = (item.priceAdjustmentEtb || 0) + (rate * (item.priceAdjustmentUsd || 0));
        return sum + totalPaEtb;
      }, 0);
      const cumAdvanceRepayment = (updatedProject.ipcTracker || []).reduce((sum, item) => {
        return sum + (item.advanceRepaymentEtb || 0);
      }, 0);
      const cumRetention = (updatedProject.ipcTracker || []).reduce((sum, item) => {
        return sum + (item.retentionEtb || 0);
      }, 0);

      if (!hasBillSummary) {
        updatedPayment.push({ item: 'Total Todate Bill Summary', amount: teVal, percent: 0 });
      }
      if (!hasRemaining) {
        updatedPayment.push({ item: 'Remaining', amount: Math.max(0, origContractETB - cumBillSummary), percent: 0 });
      }
      if (!hasPriceAdj) {
        updatedPayment.push({ item: 'Price Adjustment', amount: 0, percent: 0 });
      }
      if (!hasAdvanceRepayment) {
        updatedPayment.push({ item: 'Advance Repayment', amount: 0, percent: 0 });
      }
      if (!hasRetentionMoney) {
        updatedPayment.push({ item: 'Retention Money', amount: 0, percent: 0 });
      }

      updatedProject.payment = updatedPayment.map(p => {
        const itemLower = p.item.trim().toLowerCase();
        if (itemLower === 'total todate bill summary') {
          return {
            ...p,
            item: 'Total Todate Bill Summary',
            amount: cumBillSummary,
            percent: origContractETB > 0 ? (cumBillSummary / origContractETB) * 100 : 0
          };
        }
        if (itemLower === 'remaining') {
          const remAmt = Math.max(0, origContractETB - cumBillSummary);
          return {
            ...p,
            item: 'Remaining',
            amount: remAmt,
            percent: origContractETB > 0 ? (remAmt / origContractETB) * 100 : 0
          };
        }
        if (itemLower.includes('price adjustment')) {
          const orig = (updatedProject.origAmount || 1) * 1_000_000;
          return {
            ...p,
            amount: cumPriceAdj,
            percent: orig > 0 ? (cumPriceAdj / orig) * 100 : 0
          };
        }
        if (itemLower.includes('advance repayment')) {
          const orig = (updatedProject.origAmount || 1) * 1_000_000;
          return {
            ...p,
            amount: cumAdvanceRepayment,
            percent: orig > 0 ? (cumAdvanceRepayment / orig) * 100 : 0
          };
        }
        if (itemLower.includes('retention money')) {
          const orig = (updatedProject.origAmount || 1) * 1_000_000;
          return {
            ...p,
            amount: cumRetention,
            percent: orig > 0 ? (cumRetention / orig) * 100 : 0
          };
        }
        return p;
      });
    }

    // 3.5. Automatic bidirectional link: IPC Contractor Submission Date & Supervision Consultant Response Date to submit to Employer
    if (fields.ipcTracker !== undefined) {
      const currentSubs = updatedProject.supervisionConsultant?.submittalKpis || [];
      const updatedSubs = currentSubs.map(sub => {
        if (sub.type === 'IPC Review' || sub.id.startsWith('ipc_kpi_')) {
          const matchingIpc = fields.ipcTracker?.find(ipc => `ipc_kpi_${ipc.id}` === sub.id || ipc.paymentNo === sub.submittalNo);
          if (matchingIpc) {
            let actualDays: number | undefined = undefined;
            if (matchingIpc.submissionDate && matchingIpc.certificationDate) {
              const subTime = new Date(matchingIpc.submissionDate).getTime();
              const certTime = new Date(matchingIpc.certificationDate).getTime();
              if (!isNaN(subTime) && !isNaN(certTime) && certTime >= subTime) {
                actualDays = Math.max(0, Math.round((certTime - subTime) / (1000 * 60 * 60 * 24)));
              }
            }
            return {
              ...sub,
              submittedDate: matchingIpc.submissionDate || '',
              respondedDate: matchingIpc.certificationDate || undefined,
              actualDays,
              status: matchingIpc.certificationDate ? 'Approved / Closed' : 'Under Review',
              notes: matchingIpc.remarks || sub.notes
            };
          }
        }
        return sub;
      });

      // Ensure every IPC from ipcTracker is present in submittalKpis
      fields.ipcTracker.forEach(ipc => {
        const exists = updatedSubs.some(s => s.id === `ipc_kpi_${ipc.id}` || s.submittalNo === ipc.paymentNo);
        if (!exists) {
          let actualDays: number | undefined = undefined;
          if (ipc.submissionDate && ipc.certificationDate) {
            const subTime = new Date(ipc.submissionDate).getTime();
            const certTime = new Date(ipc.certificationDate).getTime();
            if (!isNaN(subTime) && !isNaN(certTime) && certTime >= subTime) {
              actualDays = Math.max(0, Math.round((certTime - subTime) / (1000 * 60 * 60 * 24)));
            }
          }
          updatedSubs.push({
            id: `ipc_kpi_${ipc.id}`,
            submittalNo: ipc.paymentNo || 'IPC',
            type: 'IPC Review',
            title: `Interim Payment Certificate (${ipc.paymentNo || 'IPC'}) - Period: ${ipc.period || 'Monthly'}`,
            submittedDate: ipc.submissionDate || '',
            respondedDate: ipc.certificationDate || undefined,
            targetDays: 7,
            actualDays,
            status: ipc.certificationDate ? 'Approved / Closed' : 'Under Review',
            priority: 'High',
            assignedEngineer: updatedProject.supervisionConsultant?.residentEngineerName || 'Resident Engineer / Quantity Surveyor',
            notes: ipc.remarks || `Financial IPC submitted by Contractor on ${ipc.submissionDate || 'N/A'}${ipc.certificationDate ? ` and certified on ${ipc.certificationDate} (${actualDays} days)` : ' (pending Engineer certification)'}.`
          });
        }
      });

      updatedProject.supervisionConsultant = {
        ...(updatedProject.supervisionConsultant || {}),
        submittalKpis: updatedSubs
      } as SupervisionConsultantInfo;
    } else if (fields.supervisionConsultant?.submittalKpis !== undefined && updatedProject.ipcTracker) {
      let trackerChanged = false;
      const syncedTracker = updatedProject.ipcTracker.map(ipc => {
        const match = fields.supervisionConsultant!.submittalKpis!.find(s => s.id === `ipc_kpi_${ipc.id}` || s.submittalNo === ipc.paymentNo);
        if (match) {
          const newSubDate = match.submittedDate !== undefined ? match.submittedDate : (ipc.submissionDate || '');
          const newCertDate = match.respondedDate !== undefined ? match.respondedDate : (ipc.certificationDate || '');
          if (newSubDate !== (ipc.submissionDate || '') || newCertDate !== (ipc.certificationDate || '')) {
            trackerChanged = true;
            return {
              ...ipc,
              submissionDate: newSubDate,
              certificationDate: newCertDate
            };
          }
        }
        return ipc;
      });
      if (trackerChanged) {
        updatedProject.ipcTracker = syncedTracker;
      }
    }

    // Auto-update project history too
    const rawHistProgress = updatedProject.physicalProgress !== undefined ? updatedProject.physicalProgress : currentProject.physicalProgress;
    const cleanHistProgress = typeof rawHistProgress === 'number' ? rawHistProgress : (parseFloat(String(rawHistProgress || 0)) || 0);

    // 4. Validation: Check if cumulative quantity exceeds total project length defined in contract dossier
    const validateProjectLengthExceeded = (proj: Project): string | null => {
      const contractLengthKm = proj.lengthKm || 0;
      if (contractLengthKm <= 0) return null;

      // 1. Linear Diagram executed layer segments (Main Road + Spur Road)
      let maxLinearKm = 0;
      if (proj.linear || proj.linearSpur) {
        const mainLinear = proj.linear || { subgrade: [], capping: [], subbase: [], basecourse: [], asphalt: [] };
        const spurLinear = proj.linearSpur || { subgrade: [], capping: [], subbase: [], basecourse: [], asphalt: [] };
        const layers = ['subgrade', 'capping', 'subbase', 'basecourse', 'asphalt'] as const;

        layers.forEach(layer => {
          const mainExec = (mainLinear[layer] || []).reduce((acc, seg) => acc + (seg.exec || 0), 0);
          const spurExec = (spurLinear[layer] || []).reduce((acc, seg) => acc + (seg.exec || 0), 0);
          const totalExec = mainExec + spurExec;
          if (totalExec > maxLinearKm) {
            maxLinearKm = totalExec;
          }
        });
      }

      // 2. Progress Plan & Monthly actual to-date Km
      let maxPlanActualKm = 0;
      if (proj.progressPlan && Array.isArray(proj.progressPlan)) {
        proj.progressPlan.forEach(p => {
          const val = p.actualTodate !== undefined ? p.actualTodate : (p.actualMonth || 0);
          if (val > maxPlanActualKm) maxPlanActualKm = val;
        });
      }

      // 3. Annual physical progress accomplishments (Km)
      let totalAnnualKm = 0;
      if (proj.annual && Array.isArray(proj.annual)) {
        totalAnnualKm = proj.annual.reduce((sum, a) => {
          const kmVal = a.km !== undefined ? a.km : (a.amount <= (contractLengthKm * 2) ? a.amount : 0);
          return sum + kmVal;
        }, 0);
      }

      // 4. Quantities schedule items measured in Km
      let maxQuantityExecKm = 0;
      if (proj.quantities && Array.isArray(proj.quantities)) {
        proj.quantities.forEach(q => {
          if (q.unit && q.unit.toLowerCase() === 'km') {
            if ((q.exec || 0) > maxQuantityExecKm) maxQuantityExecKm = q.exec || 0;
          } else {
            const nameLower = (q.name || '').toLowerCase();
            if (nameLower.includes('subbase') || nameLower.includes('base course') || nameLower.includes('asphalt') || nameLower.includes('subgrade')) {
              if ((q.exec || 0) > maxQuantityExecKm) maxQuantityExecKm = q.exec || 0;
            }
          }
        });
      }

      const cumulativeKm = Math.max(maxLinearKm, maxPlanActualKm, totalAnnualKm, maxQuantityExecKm);

      if (cumulativeKm > contractLengthKm) {
        return (
          `⚠️ CUMULATIVE QUANTITY EXCEEDS CONTRACT DOSSIER LENGTH\n\n` +
          `Validation Warning: The updated Total Length (Km) or physical parameters result in a cumulative executed quantity (${cumulativeKm.toFixed(2)} Km) that exceeds the total project length (${contractLengthKm.toFixed(2)} Km) defined in the Contract Specifications Dossier.\n\n` +
          `Please verify the 'Total length (Km)' setting in the contract dossier or review your executed physical quantities.`
        );
      }

      return null;
    };

    const lengthWarning = validateProjectLengthExceeded(updatedProject);
    if (lengthWarning) {
      alert(lengthWarning);
    }

    const newHistory = createProjectHistoryEntry(
      currentProject,
      fields,
      sectionName,
      cleanHistProgress,
      currentUserObj,
      150 // Keep at least 100 entries (retains up to 150)
    );

    updatedProject.history = newHistory;

    // ISOLATED PRIVATE DRAFT FOR EDITORS:
    // Editors work strictly inside an isolated private draft environment. No Editor change may affect
    // the main live database or become visible to other users until explicitly submitted and approved.
    if (
      (currentUserObj.role === 'editor' ||
      currentUserObj.role === 'era_editor' ||
      currentUserObj.role === 'consultant_editor' ||
      currentUserObj.role === 'contractor_editor') &&
      !isAiChatUpdate
    ) {
      const nowIso = new Date().toISOString();
      const draftSection = sectionName || activeTab;
      
      const existingDraftIndex = privateDrafts.findIndex(
        d => d.projectId === currentProject.id && d.section === draftSection && d.author === currentUserObj.username && d.status !== 'approved'
      );

      let updatedDrafts: PrivateDraft[];
      let targetDraftId: string;

      if (existingDraftIndex >= 0) {
        targetDraftId = privateDrafts[existingDraftIndex].id;
        const updatedDraft: PrivateDraft = {
          ...privateDrafts[existingDraftIndex],
          updatedAt: nowIso,
          snapshotData: {
            ...privateDrafts[existingDraftIndex].snapshotData,
            ...fields,
            ...(updatedProject.consultant ? { consultant: updatedProject.consultant } : {}),
            ...(updatedProject.supervisionConsultant ? { supervisionConsultant: updatedProject.supervisionConsultant } : {})
          },
          baselineData: currentProject,
          status: 'draft'
        };
        updatedDrafts = [...privateDrafts];
        updatedDrafts[existingDraftIndex] = updatedDraft;
      } else {
        targetDraftId = `draft_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const newDraft: PrivateDraft = {
          id: targetDraftId,
          projectId: currentProject.id,
          projectName: currentProject.name,
          section: draftSection,
          pageId: activeTab,
          author: currentUserObj.username,
          authorFullName: currentUserObj.fullName || currentUserObj.username,
          createdAt: nowIso,
          updatedAt: nowIso,
          status: 'draft',
          snapshotData: {
            ...fields,
            ...(updatedProject.consultant ? { consultant: updatedProject.consultant } : {}),
            ...(updatedProject.supervisionConsultant ? { supervisionConsultant: updatedProject.supervisionConsultant } : {})
          },
          baselineData: currentProject,
          grantedAccessUsernames: []
        };
        updatedDrafts = [newDraft, ...privateDrafts];
      }

      setPrivateDrafts(updatedDrafts);
      safeSetItem('era_private_drafts_v1', JSON.stringify(updatedDrafts));

      // Reflect in the editor's current local session view
      setCurrentProject(updatedProject);
      setEditConsultant(updatedProject.consultant || updatedProject.supervisionConsultant?.firmName || '');

      // Record in governance workflow audit log
      const logEntry: WorkflowAuditLogEntry = {
        id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        timestamp: nowIso,
        action: existingDraftIndex >= 0 ? 'DRAFT_UPDATED' : 'DRAFT_CREATED',
        draftId: targetDraftId,
        projectId: currentProject.id,
        projectName: currentProject.name,
        section: draftSection,
        actor: currentUserObj.username,
        actorRole: currentUserObj.role,
        details: `${currentUserObj.fullName || currentUserObj.username} (${currentUserObj.role.toUpperCase().replace('_', ' ')}) modified isolated private draft for section '${draftSection}'. Live database remains untouched.`
      };
      setWorkflowAuditLogs(prev => {
        const nextAuditLogs = [logEntry, ...prev].slice(0, 500);
        safeSetItem('era_workflow_audit_logs_v1', JSON.stringify(nextAuditLogs));
        return nextAuditLogs;
      });

      // No alert message as requested by the user
      return;
    }

    // Persist into projects database (authorized non-editor roles)
    const syncedUpdatedProject = syncProjectReportExclusionFlag(updatedProject);
    const updatedProjects = projects.map(p => p.id === currentProject.id ? syncedUpdatedProject : p);
    setProjects(updatedProjects);
    setCurrentProject(syncedUpdatedProject);
    setEditConsultant(syncedUpdatedProject.consultant || syncedUpdatedProject.supervisionConsultant?.firmName || '');
    scheduleDebouncedSetItem('era_proj_v28', () => JSON.stringify(updatedProjects), 800);

    // Register the actual project action with timestamp in the audit log
    const latestHist = updatedProject.history?.[0];
    const committedLogEntry: WorkflowAuditLogEntry = {
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      action: 'COMMITTED_TO_MAIN_DB',
      draftId: latestHist?.id || 'direct_update',
      projectId: syncedUpdatedProject.id,
      projectName: syncedUpdatedProject.name,
      section: sectionName || activeTab || 'General',
      actor: currentUserObj.username,
      actorRole: currentUserObj.role,
      details: latestHist?.details || `Updated ${sectionName || activeTab || 'project data'} on ${syncedUpdatedProject.name}.`
    };
    setWorkflowAuditLogs(prev => {
      const next = [committedLogEntry, ...prev].slice(0, 500);
      safeSetItem('era_workflow_audit_logs_v1', JSON.stringify(next));
      return next;
    });

    // Sync current update to Cloud Databases in real-time
    safeSyncProject(syncedUpdatedProject).catch(err => {
      console.warn('Project update cloud sync fell back to local storage:', err);
    });
  };

  const handleUpdateStandardRiskWeights = async (cleanWeights: Record<string, number>, summaryText?: string) => {
    if (!isStrictMasterAdmin(currentUserObj)) return;
    const normalized = setStandardRiskEvaluationWeights(cleanWeights, true);
    setStandardRiskWeights(normalized);

    const applyWeightsToProject = (p: Project): Project => {
      const nextAllocated = Array.isArray(p.kpiAllocated)
        ? p.kpiAllocated.map(item =>
            item.goalId === 'G8' && normalized[item.sscId] !== undefined
              ? { ...item, sscWt: normalized[item.sscId] }
              : item
          )
        : p.kpiAllocated;
      let nextMonthlyRecords = p.kpiMonthlyRecords;
      if (p.kpiMonthlyRecords && typeof p.kpiMonthlyRecords === 'object') {
        let changed = false;
        const copy = { ...p.kpiMonthlyRecords };
        Object.entries(copy).forEach(([mk, rec]) => {
          if (rec && !rec.isLocked && Array.isArray(rec.items)) {
            copy[mk] = {
              ...rec,
              items: rec.items.map(item =>
                item.goalId === 'G8' && normalized[item.sscId] !== undefined
                  ? { ...item, sscWt: normalized[item.sscId] }
                  : item
              )
            };
            changed = true;
          }
        });
        if (changed) nextMonthlyRecords = copy;
      }
      return {
        ...p,
        ...(nextAllocated !== undefined ? { kpiAllocated: nextAllocated } : {}),
        ...(nextMonthlyRecords !== undefined ? { kpiMonthlyRecords: nextMonthlyRecords } : {})
      };
    };

    setProjects(prev => {
      const nextList = prev.map(applyWeightsToProject);
      safeSetItem('era_proj_v28', JSON.stringify(nextList));
      return nextList;
    });
    setCurrentProject(prev => (prev ? applyWeightsToProject(prev) : prev));

    const nowIso = new Date().toISOString();
    const summary = summaryText || Object.entries(normalized).map(([k, v]) => `${k}: ${v}%`).join(', ');
    const logEntry: WorkflowAuditLogEntry = {
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: nowIso,
      action: 'COMMITTED_TO_MAIN_DB',
      draftId: 'global_risk_weights',
      projectId: currentProject?.id || 'global',
      projectName: 'All Projects (Global Standard)',
      section: 'Project Risk Evaluation (G8)',
      actor: currentUserObj?.username || 'master_admin',
      actorRole: currentUserObj?.role || 'master_admin',
      details: `Master Admin updated standard risk evaluation parameter weightages across all projects (${summary}).`
    };
    setWorkflowAuditLogs(prev => {
      const next = [logEntry, ...prev];
      safeSetItem('era_workflow_audit_logs_v1', JSON.stringify(next));
      return next;
    });

    await safeSyncRiskEvaluationWeights(normalized, currentUserObj?.username || 'master_admin');
  };

  const handleAddDirectorate = (name: string) => {
    if (isIctUserAdmin(currentUserObj)) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    if (programDirectorates.includes(trimmed)) return;
    const next = [...programDirectorates, trimmed];
    setProgramDirectorates(next);
    safeSetItem('era_directorates_v1', JSON.stringify(next));
    safeSyncConfig(pmos, next).catch(err => console.warn('Config sync failed:', err));
  };

  const handleDeleteDirectorate = (name: string) => {
    if (isIctUserAdmin(currentUserObj)) return;
    const next = programDirectorates.filter(d => d !== name);
    setProgramDirectorates(next);
    safeSetItem('era_directorates_v1', JSON.stringify(next));
    safeSyncConfig(pmos, next).catch(err => console.warn('Config sync failed:', err));
  };

  const handleAddPmo = (name: string) => {
    if (isIctUserAdmin(currentUserObj)) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    if (pmos.includes(trimmed)) return;
    const next = [...pmos, trimmed];
    setPmos(next);
    safeSetItem('era_pmos_v1', JSON.stringify(next));
    safeSyncConfig(next, programDirectorates).catch(err => console.warn('Config sync failed:', err));
  };

  const handleDeletePmo = (name: string) => {
    if (isIctUserAdmin(currentUserObj)) return;
    const next = pmos.filter(p => p !== name);
    setPmos(next);
    safeSetItem('era_pmos_v1', JSON.stringify(next));
    safeSyncConfig(next, programDirectorates).catch(err => console.warn('Config sync failed:', err));
  };

  const handleEditPmo = (oldName: string, newName: string) => {
    if (isIctUserAdmin(currentUserObj)) return;
    const trimmedNew = newName.trim();
    if (!trimmedNew || trimmedNew === oldName) return;
    if (pmos.includes(trimmedNew)) {
      alert("A PMO with this name already exists.");
      return;
    }
    const nextPmos = pmos.map(p => p === oldName ? trimmedNew : p);
    setPmos(nextPmos);
    safeSetItem('era_pmos_v1', JSON.stringify(nextPmos));
    safeSyncConfig(nextPmos, programDirectorates).catch(err => console.warn('Config sync failed:', err));

    // Update affected projects
    const nextProjects = projects.map(proj => {
      if (proj.pmo === oldName) {
        const updated = { ...proj, pmo: trimmedNew };
        safeSyncProject(updated).catch(err => console.warn('Project sync failed:', err));
        return updated;
      }
      return proj;
    });
    setProjects(nextProjects);
    safeSetItem('era_proj_v28', JSON.stringify(nextProjects));

    if (currentProject && currentProject.pmo === oldName) {
      setCurrentProject({ ...currentProject, pmo: trimmedNew });
    }
  };

  const handleEditDirectorate = (oldName: string, newName: string) => {
    if (isIctUserAdmin(currentUserObj)) return;
    const trimmedNew = newName.trim();
    if (!trimmedNew || trimmedNew === oldName) return;
    if (programDirectorates.includes(trimmedNew)) {
      alert("A Directorate with this name already exists.");
      return;
    }
    const nextDirs = programDirectorates.map(d => d === oldName ? trimmedNew : d);
    setProgramDirectorates(nextDirs);
    safeSetItem('era_directorates_v1', JSON.stringify(nextDirs));
    safeSyncConfig(pmos, nextDirs).catch(err => console.warn('Config sync failed:', err));

    // Update affected projects
    const nextProjects = projects.map(proj => {
      if (proj.programDirectorate === oldName) {
        const updated = { ...proj, programDirectorate: trimmedNew };
        safeSyncProject(updated).catch(err => console.warn('Project sync failed:', err));
        return updated;
      }
      return proj;
    });
    setProjects(nextProjects);
    safeSetItem('era_proj_v28', JSON.stringify(nextProjects));

    if (currentProject && currentProject.programDirectorate === oldName) {
      setCurrentProject({ ...currentProject, programDirectorate: trimmedNew });
    }
  };

  const handleSaveDossier = () => {
    if (!currentProject) return;
    if (!canUpdateProjectInfo(currentUserObj)) {
      alert('🔒 ACCESS RESTRICTED: Project information can only be updated by authorized personnel.');
      return;
    }

    const isLocked = Boolean(currentProject.isProjectInfoLocked);
    const isMaster = isMasterAdminOnly(currentUserObj);

    if (isLocked && !isMaster) {
      // Directorate Admin or assigned user when project information is locked
      // Can ONLY edit interim EOT days!
      handleProjectUpdate(
        { interimEotDays: editInterimEotDays },
        'Project Information: Interim EOT updated (Project Locked by Directorate Admin)'
      );
      setIsEditingDossier(false);
      return;
    }

    const trimmedConsultant = editConsultant.trim();
    const trimmedName = editProjectName.trim();
    const isContractAmountLocked = Boolean(
      currentProject.isAmountLocked ||
        currentProject.supervisionConsultant?.isContractLocked ||
        currentProject.supervisionConsultant?.contractAmountSchedule?.condition1?.isLocked
    );
    const resolvedEnableUsd = isContractAmountLocked
      ? (currentProject.enableUsdPayments !== undefined
          ? Boolean(currentProject.enableUsdPayments)
          : Boolean(currentProject.supervisionConsultant?.enableUsdPayments))
      : Boolean(editEnableUsdPayments);
    const fields: Partial<Project> = {
      name: trimmedName || currentProject.name,
      client: editClient,
      consultant: trimmedConsultant,
      supervisionConsultant: {
        ...(currentProject.supervisionConsultant || {}),
        firmName: trimmedConsultant,
        enableUsdPayments: resolvedEnableUsd
      } as SupervisionConsultantInfo,
      contractor: editContractor,
      signDate: editSignDate,
      startDate: editStartDate,
      origDays: editOrigDays,
      eotDays: editEotDays,
      interimEotDays: editInterimEotDays,
      dlpDays: editDlpDays,
      dlpStartDate: editDlpStartDate.trim() ? editDlpStartDate.trim() : undefined,
      origAmount: editOrigAmount / 1_000_000,
      provisionalSum: editProvisionalSum,
      variation: editVariation,
      enableUsdPayments: resolvedEnableUsd,
      lengthKm: editLengthKm,
      classification: editClassification,
      contractType: editContractType,
      programDirectorate: editProgramDirectorate,
      pmo: editPmo,
      regionalState: editRegionalState.length === 1 ? editRegionalState[0] : editRegionalState,
      regionalStates: editRegionalState,
      regionalStateLengths: (() => {
        if (editRegionalState.length < 2) return {};
        const cleaned: Record<string, number> = {};
        editRegionalState.forEach((r) => {
          const v = editRegionalStateLengths[r];
          if (v !== undefined && v !== null && !Number.isNaN(Number(v)) && Number(v) >= 0) {
            cleaned[r] = Number(v);
          }
        });
        return cleaned;
      })(),
      fidicContractType: editFidicContractType
    };
    handleProjectUpdate(fields, 'Project Information & Specifications updated');
    setIsEditingDossier(false);
  };

  const handleLockProjectInfo = () => {
    if (!currentProject || !currentUserObj) return;
    const canLock = currentUserObj.role === 'directorate_admin' || isMasterAdminOnly(currentUserObj);
    if (!canLock) {
      alert('🔒 ACCESS RESTRICTED: Only Directorate Admin or Master Admin can validate and lock Project Information.');
      return;
    }
    const lockedBy = currentUserObj.fullName || currentUserObj.username || 'Directorate Admin';
    handleProjectUpdate({
      isProjectInfoLocked: true,
      projectInfoLockedBy: lockedBy,
      projectInfoLockedAt: new Date().toISOString(),
      projectInfoLockedRole: currentUserObj.role
    }, 'Project Information validated and locked by Directorate Admin');
  };

  const handleUnlockProjectInfo = () => {
    if (!currentProject || !currentUserObj) return;
    if (!canUnlockLocks(currentUserObj)) {
      alert('🔒 ACCESS RESTRICTED: Project information validation lock can only be reverted or unlocked by Master Admin or ICT User Admin.');
      return;
    }
    handleProjectUpdate({
      isProjectInfoLocked: false,
      projectInfoLockedBy: undefined,
      projectInfoLockedAt: undefined,
      projectInfoLockedRole: undefined
    }, `Project Information unlocked and reverted by ${isIctUserAdmin(currentUserObj) ? 'ICT User Admin' : 'Master Admin'}`);
  };

  const getApprovedClaimsCostSum = (proj: Project) => {
    if (proj.approvedClaimsCostSum !== undefined) return proj.approvedClaimsCostSum;
    if (!(proj as any).contractClaimsList) return 0;
    return ((proj as any).contractClaimsList || [])
      .filter((c: any) => c.status?.toLowerCase() === 'approved')
      .reduce((sum: number, c: any) => sum + (c.costApproved || 0), 0);
  };


  const handleClearHistory = () => {
    if (!currentProject || isIctUserAdmin(currentUserObj)) return;
    handleProjectUpdate({ history: [] }, 'Cleared Auditor History');
  };

  const handleTakeSnapshot = (customName: string) => {
    if (!currentProject) return;
    handleProjectUpdate({}, customName || 'Manual Audit Snapshot');
  };

  const handleUpdateVantaSettings = (color: string, bg: string, points: number) => {
    setVantaColor(color);
    setVantaBgColor(bg);
    setVantaPoints(points);
  };

  const handleResetVanta = () => {
    setVantaColor('#3b82f6');
    setVantaBgColor('#f8fafc');
    setVantaPoints(14);
  };

  const handleUpdateCustomColors = (bg: string, txt: string, word: string, txtBg: string, chartTooltipBg: string) => {
    setCustomBgColor(bg);
    setCustomTxtColor(txt);
    setCustomWordColor(word);
    setCustomTxtBgColor(txtBg);
    setCustomChartTooltipBgColor(chartTooltipBg);
    safeSetItem('era_custom_bg', bg);
    safeSetItem('era_custom_txt', txt);
    safeSetItem('era_custom_word', word);
    safeSetItem('era_custom_txt_bg', txtBg);
    safeSetItem('era_custom_chart_tooltip_bg', chartTooltipBg);
  };

  const handleResetCustomColors = () => {
    setCustomBgColor('');
    setCustomTxtColor('');
    setCustomWordColor('');
    setCustomTxtBgColor('');
    setCustomChartTooltipBgColor('');
    localStorage.removeItem('era_custom_bg');
    localStorage.removeItem('era_custom_txt');
    localStorage.removeItem('era_custom_word');
    localStorage.removeItem('era_custom_txt_bg');
    localStorage.removeItem('era_custom_chart_tooltip_bg');
  };

  return (
    <div className={`min-h-screen overflow-x-hidden fit-page-horizontal text-slate-800 dark:text-slate-100 flex flex-col font-sans transition-colors duration-300 relative ${themeSettings.wallpaper ? 'bg-slate-50/75 dark:bg-slate-900/80 backdrop-blur-xs' : 'bg-slate-50/50 dark:bg-slate-900/60'} pb-12`}>
      
      {/* Dynamic Style Injection for Theme Settings & custom color overrides */}
      {(() => {
        const safeCssColor = (val?: string) => (val && /^#[0-9a-fA-F]{3,8}$/.test(val.trim()) ? val.trim() : '');
        const safeHexBg = safeCssColor(customBgColor);
        const safeHexTxt = safeCssColor(customTxtColor);
        const safeHexWord = safeCssColor(customWordColor);
        const safeHexTxtBg = safeCssColor(customTxtBgColor);
        const safeHexTooltip = safeCssColor(customChartTooltipBgColor);
        const safeAccent = safeCssColor(themeSettings.accentColor);
        const safeColEng = Number(themeSettings.colEngineerWidth) || 32;
        const safeColCtr = Number(themeSettings.colContractorWidth) || 32;
        const safeColFirm = Number(themeSettings.colFirmWidth) || 32;
        const shouldInject =
          (themeSettings.preset && themeSettings.preset !== 'light-slate') ||
          safeAccent ||
          safeHexBg ||
          safeHexTxt ||
          safeHexWord ||
          safeHexTxtBg ||
          safeHexTooltip;
        if (!shouldInject) return null;
        return (
        <style dangerouslySetInnerHTML={{__html: `
          ${themeSettings.preset === 'midnight-blue' ? `
            body, .min-h-screen {
              background-color: #0b132b !important;
            }
            .bg-white, .dark\\:bg-slate-800, .bg-slate-900, .bg-slate-850, .dark\\:bg-slate-850 {
              background-color: #1c2541 !important;
              border-color: #2e3a59 !important;
            }
            .bg-slate-50, .bg-slate-100, .dark\\:bg-slate-900, .dark\\:bg-slate-950 {
              background-color: #0b132b !important;
            }
          ` : ''}
          ${themeSettings.preset === 'cyber-blueprint' ? `
            body, .min-h-screen {
              background-color: #02121d !important;
            }
            .bg-white, .dark\\:bg-slate-800, .bg-slate-900, .bg-slate-850, .dark\\:bg-slate-850 {
              background-color: #002538 !important;
              border-color: #004666 !important;
            }
            .bg-slate-50, .bg-slate-100, .dark\\:bg-slate-900, .dark\\:bg-slate-950 {
              background-color: #02121d !important;
            }
          ` : ''}
          ${themeSettings.preset === 'sepia-warmth' ? `
            body, .min-h-screen {
              background-color: #faf6ee !important;
              color: #2d2621 !important;
            }
            .bg-white, .dark\\:bg-slate-800, .bg-slate-900, .bg-slate-850, .dark\\:bg-slate-850 {
              background-color: #f4ede0 !important;
              border-color: #e2d7c5 !important;
            }
            .bg-slate-50, .bg-slate-100, .dark\\:bg-slate-900, .dark\\:bg-slate-950 {
              background-color: #faf6ee !important;
            }
            p, span, td, th {
              color: #2d2621 !important;
            }
          ` : ''}
          ${themeSettings.preset === 'deep-dark' ? `
            body, .min-h-screen {
              background-color: #090d16 !important;
            }
            .bg-white, .dark\\:bg-slate-800, .bg-slate-900, .bg-slate-850, .dark\\:bg-slate-850 {
              background-color: #0f172a !important;
              border-color: #1e293b !important;
            }
          ` : ''}
          :root {
            ${safeAccent ? `--era-theme-accent: ${safeAccent};` : ''}
            --col-engineer-width: ${safeColEng}%;
            --col-contractor-width: ${safeColCtr}%;
            --col-firm-width: ${safeColFirm}%;
          }
          ${safeAccent ? `
            .bg-blue-600, .hover\\:bg-blue-600:hover, .hover\\:bg-blue-700:hover {
              background-color: ${safeAccent} !important;
            }
            .text-blue-600, .dark\\:text-blue-400 {
              color: ${safeAccent} !important;
            }
            .border-blue-500, .border-blue-600 {
              border-color: ${safeAccent} !important;
            }
          ` : ''}
          ${safeHexBg ? `
            body, .min-h-screen, .bg-slate-50, .bg-slate-50\\/50, .bg-slate-100, .bg-slate-50\\/40, .bg-slate-950\\/50 {
              background-color: ${safeHexBg} !important;
            }
            .bg-white, .dark\\:bg-slate-800, .bg-slate-900, .bg-slate-850, .dark\\:bg-slate-850 {
              background-color: ${safeHexBg}f4 !important;
              border-color: rgba(255, 255, 255, 0.08) !important;
            }
          ` : ''}
          ${safeHexTxtBg ? `
            .bg-white, .dark\\:bg-slate-800, .bg-slate-900, .bg-slate-850, .dark\\:bg-slate-850, input, select, textarea, td, th, .bg-slate-50\\/50, .bg-slate-50\\/40 {
              background-color: ${safeHexTxtBg} !important;
              background: ${safeHexTxtBg} !important;
              border-color: rgba(0, 0, 0, 0.1) !important;
            }
          ` : ''}
          ${safeHexTxt ? `
            body, p, span, td, th, input, select, textarea, label {
              color: ${safeHexTxt} !important;
            }
            .text-slate-400, .text-slate-500, .text-slate-600, .text-slate-700, .dark\\:text-slate-400, .text-slate-550, .text-slate-450 {
              color: ${safeHexTxt}cc !important;
            }
          ` : ''}
          ${safeHexWord ? `
            h1, h2, h3, h4, .font-bold, font-semibold, font-black, button, strong {
              color: ${safeHexWord} !important;
            }
            svg {
              stroke: ${safeHexWord} !important;
            }
          ` : ''}
          ${safeHexTooltip ? `
            .recharts-default-tooltip {
              background-color: ${safeHexTooltip} !important;
              background: ${safeHexTooltip} !important;
              border: 1px solid ${safeHexWord || '#475569'} !important;
              border-radius: 8px !important;
            }
            .recharts-default-tooltip .recharts-tooltip-item, .recharts-default-tooltip span, .recharts-tooltip-label {
              color: ${safeHexTxt || '#ffffff'} !important;
            }
          ` : ''}
        `}} />
        );
      })()}

      {/* Dynamic Background Wallpaper with Blur & Opacity Contrast */}
      {themeSettings.wallpaper ? (
        <div 
          className="fixed inset-0 pointer-events-none z-0 bg-cover bg-center bg-no-repeat transition-all duration-300"
          style={{
            backgroundImage: `url("${themeSettings.wallpaper}")`,
            filter: (themeSettings.blur || 0) > 0 ? `blur(${themeSettings.blur}px)` : 'none',
            transform: (themeSettings.blur || 0) > 0 ? 'scale(1.04)' : 'none',
          }}
        />
      ) : null}

      {themeSettings.wallpaper ? (
        <div 
          className="fixed inset-0 pointer-events-none z-0 bg-slate-950 transition-opacity duration-300"
          style={{
            opacity: (themeSettings.opacity ?? 30) / 100,
          }}
        />
      ) : null}
      
      {/* Interactive 3D constellation animation */}
      <ThreeDAnimatedBackground darkMode={darkMode} />
      
      {/* Decorative Blur elements */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-blue-400/10 dark:bg-blue-500/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-12 left-0 w-96 h-96 bg-amber-400/10 dark:bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />

      {/* Pages Swapper */}
      <AnimatePresence mode="wait">
        {currentPage === 'login' && (
          <motion.div
            key="login"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex-1"
          >
            <LoginPage 
              onLoginSuccess={handleLoginSuccess}
              getUsers={getUsers}
              saveUsers={saveUsers}
            />
          </motion.div>
        )}

        {currentPage === 'projects' && currentUserObj && (
          <motion.div
            key="projects"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex-1"
          >
            <ProjectsPage
              projects={projects}
              currentUserObj={currentUserObj}
              themeSettings={themeSettings}
              onUpdateThemeSettings={handleUpdateTheme}
              pendingApprovals={pendingApprovals}
              onSelectProject={handleSelectProject}
              onAddNewProject={handleAddNewProject}
              onDeleteProject={handleDeleteProject}
              onUpdateProjectStatus={handleUpdateProjectStatus}
              onUpdateProject={handleProjectUpdate}
              initialStatusFilter={projectsPageStatusFilter}
              onStatusFilterChange={setProjectsPageStatusFilter}
              onLogout={handleLogout}
              onOpenProfile={() => setShowProfile(true)}
              onOpenApprovals={() => setShowApprovals(true)}
              onOpenAdmin={() => setShowAdmin(true)}
              onOpenPendingUserApproval={() => {
                dismissedUsernamesRef.current.clear();
                const isMaster = Boolean(
                  currentUserObj?.role === 'admin' || 
                  currentUserObj?.role === 'master_admin' || 
                  currentUserObj?.role === 'ict_user_admin' ||
                  currentUserObj?.role === 'cpm_admin' || 
                  currentUserObj?.username === 'proj_1781786415663' ||
                  (currentUserObj?.username && currentUserObj.username.toLowerCase().includes('ersido'))
                );
                const isDir = currentUserObj?.role === 'directorate_admin';
                const isPmo = currentUserObj?.role === 'pmo_admin';
                const pending = usersListState.filter(u => {
                  if (!u || !u.isPendingApproval) return false;
                  if (isMaster) return true;
                  if (isDir) return !u.assignedDirectorate || u.assignedDirectorate === currentUserObj?.assignedDirectorate;
                  if (isPmo) return !u.assignedPmo || u.assignedPmo === currentUserObj?.assignedPmo;
                  return false;
                });
                setPendingUserPopups(pending);
              }}
              onOpenDrafts={() => setShowDraftsPlayground(true)}
              onOpenUserGuide={() => setIsUserGuideOpen(true)}
              onOpenSettings={() => setIsThemeCustomizerOpen(true)}
              onOpenThemeCustomizer={() => setIsThemeCustomizerOpen(true)}
              onSaveToCloud={async () => {
                try {
                  const isMasterAdmin = currentUserObj.role === 'admin' || currentUserObj.role === 'master_admin' || currentUserObj.username === 'proj_1781786415663';
                  
                  const accessibleProjects = projects.filter(p => {
                    if (isMasterAdmin) return true;
                    if (currentUserObj.role === 'directorate_admin') return (p.programDirectorate || 'Southern') === currentUserObj.assignedDirectorate;
                    if (currentUserObj.role === 'pmo_admin') return (p.pmo || '') === currentUserObj.assignedPmo;
                    const allowed = currentUserObj.accessibleProjects || [];
                    return allowed.includes(p.id);
                  });

                  for (const p of accessibleProjects) {
                    await safeSyncProject(p);
                  }
                  
                  alert('All inputs and changes have been successfully synchronized to the database.');
                } catch (err) {
                  console.error('Failed to sync to database:', err);
                  alert('Failed to sync to the database. Please try again.');
                }
              }}
              onlineUsers={onlinePeers}
              programDirectorates={programDirectorates}
              pmos={pmos}
              allUsers={usersListState}
            />
          </motion.div>
        )}

        {currentPage === 'dashboard' && currentProject && currentUserObj && (
          <motion.div
            key="dashboard"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex-grow max-w-[1680px] mx-auto p-3 md:p-5 w-full space-y-3 sm:space-y-4 relative z-10"
          >
            {/* Project Cockpit Header */}
            <header className="bg-white dark:bg-slate-850 px-3 py-1 sm:px-3.5 sm:py-1 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xs flex flex-col gap-1 print:hidden">
              {/* Row 1: Dedicated Row for Project Name Container */}
              <div className="flex items-center gap-2.5 w-full">
                <button
                  onClick={() => {
                    if (isProjectClosed(currentProject.status)) {
                      setProjectsPageStatusFilter('Archived');
                    } else {
                      setProjectsPageStatusFilter('All');
                    }
                    setCurrentPage('projects');
                    setCurrentProject(null);
                    setCurrentProjectId(null);
                  }}
                  className="p-1 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 border border-slate-200 dark:border-slate-700/60 rounded-md transition shrink-0"
                  title={isProjectClosed(currentProject.status) ? "Back to Archived Portfolio" : "Back to Active Portfolios"}
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-slate-500" />
                </button>
                {logoError ? (
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center border border-slate-250 bg-gradient-to-br from-emerald-600 via-amber-500 to-red-500 p-0.5 shrink-0 shadow-2xs">
                    <div className="w-full h-full bg-slate-900 rounded-[6px] flex flex-col items-center justify-center border border-white/20">
                      <span className="text-[8px] font-black tracking-tighter text-amber-400 font-mono leading-none">E.R.A</span>
                      <span className="text-[3.5px] font-bold text-white uppercase tracking-widest leading-none scale-90">Roads</span>
                    </div>
                  </div>
                ) : (
                  <div className="w-6 h-6 sm:w-7 sm:h-7 bg-white rounded-md border border-slate-200 dark:border-slate-700/60 p-0.5 flex items-center justify-center overflow-hidden shrink-0 print-logo-container print:w-7 print:h-7">
                    <img
                      src={eraLogo}
                      alt="Ethiopian Roads Administration Logo"
                      className="w-full h-full object-contain print-logo-min"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  {isEditingProjectName && (currentUserObj?.role === 'admin' || currentUserObj?.username === 'proj_1781786415663') ? (
                    <div className="flex items-center gap-2 max-w-xl w-full">
                      <input
                        type="text"
                        value={editProjectName}
                        onChange={(e) => setEditProjectName(e.target.value)}
                        className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-sm font-bold rounded-lg text-slate-800 dark:text-zinc-100 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                        placeholder="Project Name"
                        autoFocus
                      />
                      <button
                        onClick={() => {
                          if (editProjectName.trim()) {
                            handleProjectUpdate({ name: editProjectName.trim() }, 'Project Name Changed');
                          }
                          setIsEditingProjectName(false);
                        }}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-2.5 py-1 rounded-lg text-xs shrink-0"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => {
                          setIsEditingProjectName(false);
                          setEditProjectName(currentProject.name);
                        }}
                        className="bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 px-2.5 py-1 rounded-lg text-xs shrink-0"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-0 min-w-0">
                      <div className="flex items-center gap-1.5 group/title flex-wrap">
                        <h1 
                          onClick={() => {
                            if (isProjectClosed(currentProject.status)) {
                              setProjectsPageStatusFilter('Archived');
                            } else {
                              setProjectsPageStatusFilter('All');
                            }
                            setCurrentPage('projects');
                            setCurrentProject(null);
                            setCurrentProjectId(null);
                          }}
                          className="text-sm sm:text-base font-black text-slate-850 dark:text-white uppercase leading-tight cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 transition"
                          title="Click to return to project selection list"
                        >
                          {currentProject.name}
                        </h1>
                        {isProjectClosed(currentProject.status) && (
                          <span 
                            className="text-[9.5px] uppercase font-black px-2 py-0.5 rounded-md border bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 flex items-center gap-1 shadow-2xs shrink-0"
                            title="This project is stored in the Archive Repository (Data entry frozen, accessible from Archive)"
                          >
                            <Archive className="w-3 h-3 text-slate-500" />
                            <span>Archived Portfolio</span>
                          </span>
                        )}
                        {(currentUserObj?.role === 'admin' || currentUserObj?.username === 'proj_1781786415663') && (
                          <button
                            onClick={() => setIsEditingProjectName(true)}
                            className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-blue-500 transition shrink-0 text-xs"
                            title="Click to edit project name"
                          >
                            ✏️
                          </button>
                        )}
                        {isRecentlyUpdated(currentProject.lastModifiedAt) && (
                          <span 
                            className="text-[9px] font-black uppercase px-1.5 py-0.2 rounded-md border bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-400/50 flex items-center gap-1 shadow-2xs animate-pulse shrink-0"
                            title={`Project updated within the last 24 hours (${currentProject.lastModifiedAt ? new Date(currentProject.lastModifiedAt).toLocaleString() : ''})`}
                          >
                            <Sparkles className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Updated {formatRelativeTime(currentProject.lastModifiedAt)}</span>
                          </span>
                        )}
                        {(() => {
                          const isCompletedOrTerminated =
                            isProjectClosed(currentProject.status) ||
                            currentProject.status === 'Completed' ||
                            currentProject.status === 'Terminated';
                          if (isCompletedOrTerminated) return null;
                          const revCompDate = getRevisedCompletionDate(
                            currentProject.startDate,
                            currentProject.origDays,
                            currentProject.eotDays || 0,
                            currentProject.interimEotDays || 0
                          );
                          if (!revCompDate) return null;
                          const todayStart = new Date();
                          todayStart.setHours(0, 0, 0, 0);
                          const compDayStart = new Date(revCompDate);
                          compDayStart.setHours(0, 0, 0, 0);
                          const daysLeft = Math.round((compDayStart.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24));
                          if (daysLeft < 0 || daysLeft > 30) return null;
                          const isCritical = daysLeft <= 7;
                          const label =
                            daysLeft === 0
                              ? 'Completion Due Today'
                              : daysLeft === 1
                              ? 'Completes Tomorrow (1d)'
                              : `Completes in ${daysLeft} Days`;
                          return (
                            <span
                              className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border flex items-center gap-1 shadow-2xs shrink-0 ${
                                isCritical
                                  ? 'bg-rose-500/15 dark:bg-rose-500/25 text-rose-700 dark:text-rose-300 border-rose-400/70 animate-pulse'
                                  : 'bg-amber-500/15 dark:bg-amber-500/25 text-amber-800 dark:text-amber-300 border-amber-400/70'
                              }`}
                              title={`Urgent: Revised Completion Date is ${getRevisedCompletionDateStr(currentProject.startDate, currentProject.origDays, currentProject.eotDays, currentProject.interimEotDays)} (${daysLeft} day${daysLeft === 1 ? '' : 's'} remaining)`}
                            >
                              <AlertTriangle className={`w-3 h-3 shrink-0 ${isCritical ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`} />
                              <span>{label}</span>
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Row 2: Approved By & Action Buttons below the Project Name */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pt-1 border-t border-slate-100 dark:border-slate-800/60">
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                  {currentProject.approvedBy && (
                    <p className="text-[9.5px] md:text-[10.5px] text-slate-500 dark:text-slate-400 font-semibold tracking-wide flex items-center gap-1 flex-wrap">
                      <span className="text-emerald-600 dark:text-emerald-400 font-extrabold bg-emerald-50 dark:bg-emerald-950/20 px-2 py-0.5 rounded-md border border-emerald-100 dark:border-emerald-900/30 flex items-center gap-1 shadow-2xs">
                        ⚖️ Approved By: {currentProject.approvedBy} ({currentProject.approverRole || 'Approver'}) at {new Date(currentProject.approvedAt || '').toLocaleDateString()}
                      </span>
                    </p>
                  )}
                </div>

                {/* Utility switches */}
                <div className="flex items-center gap-1 flex-wrap sm:ml-auto">
                <button
                  onClick={async () => {
                    if (!currentProject || !currentUserObj) return;

                    if (
                      currentUserObj.role === 'editor' ||
                      currentUserObj.role === 'era_editor' ||
                      currentUserObj.role === 'consultant_editor' ||
                      currentUserObj.role === 'contractor_editor'
                    ) {
                      // No alert message as requested by user
                      setActiveTab('approvalWorkflow');
                      return;
                    }

                    try {
                      const weightedProject = {
                        ...currentProject,
                        lastModifiedBy: currentUserObj.username,
                        lastModifiedAt: new Date().toISOString(),
                        lastModifiedSection: 'Direct project database save',
                        approvedBy: currentUserObj.username,
                        approvedAt: new Date().toISOString(),
                        approverRole: currentUserObj.role
                      };
                      if (!weightedProject.progressPlanHistory || weightedProject.progressPlanHistory.length === 0) {
                        try {
                          const b = localStorage.getItem(`era_hist_backup_${currentProject.id}`);
                          if (b) {
                            const parsed = JSON.parse(b);
                            if (Array.isArray(parsed) && parsed.length > 0) {
                              weightedProject.progressPlanHistory = parsed;
                            }
                          }
                        } catch {}
                      }
                      await safeSyncProject(weightedProject);
                      
                      setCurrentProject(weightedProject);
                      const updatedProjs = projects.map(p => p.id === weightedProject.id ? weightedProject : p);
                      setProjects(updatedProjs);
                      safeSetItem('era_proj_v28', JSON.stringify(updatedProjs));
                      
                      triggerDbSavedPopup({
                        title: 'Saved on Database',
                        message: 'All modified project parameters and metrics have been synchronized and saved on the database.',
                        details: `Project: ${weightedProject.name} (ID: ${weightedProject.id})`
                      });
                    } catch (err) {
                      console.error('Failed to sync to database:', err);
                      alert('Failed to sync to the database. Please try again.');
                    }
                  }}
                  className={`rounded-full border flex items-center gap-1 text-[9px] font-extrabold text-white px-2 py-0.5 transition shadow-2xs ${
                    (currentUserObj?.role === 'editor' || currentUserObj?.role === 'era_editor' || currentUserObj?.role === 'consultant_editor' || currentUserObj?.role === 'contractor_editor') 
                      ? 'bg-indigo-600 hover:bg-indigo-700 border-indigo-700' 
                      : 'bg-blue-600 hover:bg-blue-700 border-blue-700'
                  }`}
                  title={(currentUserObj?.role === 'editor' || currentUserObj?.role === 'era_editor' || currentUserObj?.role === 'consultant_editor' || currentUserObj?.role === 'contractor_editor') ? 'Save Private Draft' : 'Save to Database'}
                >
                  <CheckCircle className="w-2.5 h-2.5" />
                  <span>{(currentUserObj?.role === 'editor' || currentUserObj?.role === 'era_editor' || currentUserObj?.role === 'consultant_editor' || currentUserObj?.role === 'contractor_editor') ? 'Private Draft Workspace' : 'Save to Database'}</span>
                </button>
                {/* Workflow & Approvals Shortcut (Scoped strictly to currently opened project) */}
                <button
                  onClick={() => setShowApprovals(true)}
                  className={`rounded-full border flex items-center gap-1 text-[9px] font-extrabold px-2 py-0.5 transition shadow-2xs ${
                    hasApprovalCredentials(currentUserObj)
                      ? currentProjectPendingApprovals.length > 0
                        ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-600 animate-pulse'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700'
                      : (currentUserObj?.role === 'editor' || currentUserObj?.role === 'era_editor' || currentUserObj?.role === 'consultant_editor' || currentUserObj?.role === 'contractor_editor')
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-700'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                  }`}
                  title={(currentUserObj?.role === 'editor' || currentUserObj?.role === 'era_editor' || currentUserObj?.role === 'consultant_editor' || currentUserObj?.role === 'contractor_editor') ? `Manage Private Drafts for ${currentProject?.name}` : `Review & Certify Approvals for ${currentProject?.name}`}
                >
                  <ShieldCheck className="w-2.5 h-2.5" />
                  <span>
                    {(currentUserObj?.role === 'editor' || currentUserObj?.role === 'era_editor' || currentUserObj?.role === 'consultant_editor' || currentUserObj?.role === 'contractor_editor') ? 'Private Drafts' : 'Project Approvals'}
                    {hasApprovalCredentials(currentUserObj) && currentProjectPendingApprovals.length > 0 && (
                      <span className="ml-1 px-1 py-0.1 bg-white text-amber-700 rounded-full text-[8px] font-black">
                        {currentProjectPendingApprovals.length}
                      </span>
                    )}
                  </span>
                </button>
                {isMasterAdmin && usersListState.some(u => u && u.isPendingApproval) && (
                  <button
                    onClick={() => {
                      dismissedUsernamesRef.current.clear();
                      const isMaster = Boolean(
                        currentUserObj?.role === 'admin' || 
                        currentUserObj?.role === 'master_admin' || 
                        currentUserObj?.role === 'ict_user_admin' ||
                        currentUserObj?.role === 'cpm_admin' || 
                        currentUserObj?.username === 'proj_1781786415663' ||
                        (currentUserObj?.username && currentUserObj.username.toLowerCase().includes('ersido'))
                      );
                      const isDir = currentUserObj?.role === 'directorate_admin';
                      const isPmo = currentUserObj?.role === 'pmo_admin';
                      const pending = usersListState.filter(u => {
                        if (!u || !u.isPendingApproval) return false;
                        if (isMaster) return true;
                        if (isDir) return !u.assignedDirectorate || u.assignedDirectorate === currentUserObj?.assignedDirectorate;
                        if (isPmo) return !u.assignedPmo || u.assignedPmo === currentUserObj?.assignedPmo;
                        return false;
                      });
                      setPendingUserPopups(pending);
                    }}
                    className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white rounded-full border border-amber-600 flex items-center gap-1 text-[10px] font-black px-2.5 py-1 transition shadow-2xs animate-pulse cursor-pointer"
                    title="Review and approve pending user credentials"
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>Approve ({usersListState.filter(u => u && u.isPendingApproval).length})</span>
                  </button>
                )}
                <button
                  onClick={() => window.print()}
                  className="bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 p-1 rounded-full border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-blue-500 transition"
                  title="Print Current Tab"
                >
                  <Printer className="w-3 h-3" />
                </button>
                <button
                  onClick={handleToggleDarkMode}
                  className="bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 p-1 rounded-full border border-slate-200 dark:border-slate-700 text-slate-500 transition cursor-pointer"
                  title="Toggle Mode"
                >
                  {darkMode ? <Sun className="w-3 h-3 text-amber-500" /> : <Moon className="w-3 h-3 text-blue-500" />}
                </button>
                <button
                  onClick={() => setShowProfile(true)}
                  className="bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 p-1 rounded-full border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-blue-500 transition cursor-pointer flex items-center justify-center"
                  title="User Profile & Security Settings"
                >
                  <UserIcon className="w-3 h-3" />
                </button>
              </div>
            </div>
          </header>

            {/* Project-Specific Pending Approvals Alert Banner (Displayed within the project when opening it) */}
            {hasApprovalCredentials(currentUserObj) && currentProjectPendingApprovals.length > 0 && showProjectApprovalBanner && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-amber-500/5 border border-amber-500/30 dark:border-amber-500/40 rounded-xl p-2 sm:p-2.5 mb-1.5 flex items-center justify-between flex-wrap gap-2 shadow-2xs print:hidden"
              >
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-2xs animate-pulse">
                    <ShieldAlert className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <div className="font-bold text-[11px] sm:text-xs text-slate-850 dark:text-white flex items-center gap-1.5">
                      <span>{currentProjectPendingApprovals.length} Pending Approval Request{currentProjectPendingApprovals.length > 1 ? 's' : ''} for {currentProject.name}</span>
                      <span className="text-[8.5px] font-black uppercase px-1.5 py-0.2 rounded bg-amber-500 text-white shadow-2xs">
                        Action Required
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-slate-300">
                      Review submitted field variations before committing changes to the live project baseline.
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setShowApprovals(true)}
                    className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[10.5px] font-extrabold transition shadow-2xs flex items-center gap-1 cursor-pointer"
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span>Review ({currentProjectPendingApprovals.length})</span>
                  </button>
                  <button
                    onClick={() => setShowProjectApprovalBanner(false)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs p-1 rounded-md hover:bg-slate-200/50 dark:hover:bg-slate-800 transition cursor-pointer"
                    title="Dismiss notification"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            )}

            {/* Editor-Specific Private Draft Banner with ticking 10-minute session countdown */}
            {currentUserObj && (
              currentUserObj.role === 'editor' || 
              currentUserObj.role === 'era_editor' || 
              currentUserObj.role === 'consultant_editor' || 
              currentUserObj.role === 'contractor_editor'
            ) && currentProject && activeTab !== 'submittalLog' && (
              (() => {
                const authorDrafts = privateDrafts.filter(d => 
                  d.projectId === currentProject.id && 
                  d.author === currentUserObj.username &&
                  (d.status === 'draft' || d.status === 'changes_requested')
                );
                
                const nowMs = Date.now();
                const activeUnexpired = authorDrafts.filter(d => {
                  const elapsedMs = nowMs - new Date(d.updatedAt).getTime();
                  return elapsedMs < 10 * 60 * 1000;
                });

                if (activeUnexpired.length === 0) return null;

                return (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-gradient-to-r from-indigo-500/15 via-indigo-500/10 to-indigo-500/5 border border-indigo-500/30 dark:border-indigo-500/40 rounded-2xl p-3.5 mb-2 flex items-center justify-between flex-wrap gap-3 shadow-xs print:hidden"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs animate-pulse">
                        <Clock className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="font-black text-xs sm:text-sm text-slate-850 dark:text-white flex items-center gap-2">
                          <span>📝 Active Private Draft Workspace ({activeUnexpired.length} section{activeUnexpired.length > 1 ? 's' : ''} modified)</span>
                          <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-indigo-600 text-white shadow-2xs">
                            Sandbox Mode
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 flex flex-col gap-1">
                          <div>
                            You are viewing your local draft changes. These changes are isolated from other users.
                          </div>
                          <div className="flex items-center gap-2 flex-wrap mt-1">
                            {activeUnexpired.map(d => {
                              const elapsedMs = nowMs - new Date(d.updatedAt).getTime();
                              const remainingMs = Math.max(0, 10 * 60 * 1000 - elapsedMs);
                              const remMins = Math.floor(remainingMs / 60000);
                              const remSecs = Math.floor((remainingMs % 60000) / 1000);
                              return (
                                <span key={d.id} className="inline-flex items-center gap-1.5 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900 px-2.5 py-0.7 rounded-lg text-[10px] font-bold text-indigo-700 dark:text-indigo-300 shadow-3xs">
                                  <strong>{d.section}</strong>: expires in <span className="font-black text-amber-600 dark:text-amber-400 font-mono">{remMins}m {remSecs}s</span>
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setActiveTab('approvalWorkflow')}
                        className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Submit Private Drafts ({activeUnexpired.length})</span>
                      </button>
                    </div>
                  </motion.div>
                );
              })()
            )}

            {/* Editor-Specific Submitted Draft Banner - Persistent Waiting State until Approver Decision */}
            {currentUserObj && (
              currentUserObj.role === 'editor' || 
              currentUserObj.role === 'era_editor' || 
              currentUserObj.role === 'consultant_editor' || 
              currentUserObj.role === 'contractor_editor'
            ) && currentProject && activeTab !== 'submittalLog' && (
              (() => {
                const submittedDrafts = privateDrafts.filter(d => 
                  d.projectId === currentProject.id && 
                  d.author === currentUserObj.username &&
                  d.status === 'submitted'
                );

                if (submittedDrafts.length === 0) return null;

                return (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/5 border-2 border-amber-500/40 dark:border-amber-500/50 rounded-2xl p-3.5 mb-2 flex items-center justify-between flex-wrap gap-3 shadow-xs print:hidden"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs animate-spin">
                        <Clock className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="font-black text-xs sm:text-sm text-slate-850 dark:text-white flex items-center gap-2">
                          <span>⏳ Waiting on Approver Review ({submittedDrafts.length} section{submittedDrafts.length > 1 ? 's' : ''} submitted)</span>
                          <span className="text-[9px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-amber-500 text-white shadow-2xs">
                            Waiting in Queue
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 flex flex-col gap-1">
                          <div>
                            Your submitted submittal is actively waiting in the queue until an Approver, PMO, or Directorate Admin reviews and either <strong>approves</strong> (incorporating into the live project) or <strong>rejects</strong> your request.
                          </div>
                          <div className="flex items-center gap-2 flex-wrap mt-1">
                            {submittedDrafts.map(d => (
                              <span key={d.id} className="inline-flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 px-2.5 py-0.7 rounded-lg text-[10px] font-bold text-amber-800 dark:text-amber-300 shadow-3xs">
                                <strong>{d.section}</strong>: Submitted at {new Date(d.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • <em>Waiting on Approver Decision</em>
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setActiveTab('approvalWorkflow')}
                        className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>View Waiting Queue ({submittedDrafts.length})</span>
                      </button>
                    </div>
                  </motion.div>
                );
              })()
            )}

            {/* Contract Specifications Cards deck */}
            <section className="bg-white dark:bg-slate-850 py-2.5 px-4 border border-slate-100 dark:border-slate-800 shadow-sm rounded-2xl grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs font-semibold text-slate-700 dark:text-slate-300 print:hidden">
              <div className="py-1 px-1.5 border-r border-slate-100 dark:border-slate-800/80 flex flex-col justify-center">
                <span className="text-[9px] text-slate-400 font-extrabold uppercase block tracking-wider mb-0.5">Original Contract Amount</span>
                <span className="text-xs sm:text-sm font-black font-mono text-slate-800 dark:text-white leading-none">
                  <AnimatedCounter value={currentProject.origAmount * 1_000_000} prefix="Br. " />
                </span>
              </div>
              <div className="py-1 px-1.5 lg:border-r border-slate-150 dark:border-slate-800/80 flex flex-col justify-center">
                <span className="text-[9px] text-slate-400 font-extrabold uppercase block tracking-wider mb-0.5">Revised Contract Amount</span>
                <span className="text-xs sm:text-sm font-black font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20 px-1.5 py-0.5 rounded leading-none w-fit">
                  <AnimatedCounter value={(currentProject.origAmount * 1_000_000) + (currentProject.variation || 0)} prefix="Br. " />
                </span>
              </div>
              <div className="py-1 px-1.5 border-r border-slate-150 dark:border-slate-800/80 flex flex-col justify-center">
                <span className="text-[9px] text-slate-400 font-extrabold uppercase block tracking-wider mb-0.5">Commencement Date</span>
                <span className="text-xs sm:text-sm font-black text-amber-600 dark:text-amber-500 leading-none">
                  {formatDateStr(currentProject.startDate)}
                </span>
                <span className="text-[8px] text-slate-400 block mt-0.5 font-normal leading-tight">
                  Project official start date
                </span>
              </div>
              {(() => {
                const isCompletedOrTerminated =
                  isProjectClosed(currentProject.status) ||
                  currentProject.status === 'Completed' ||
                  currentProject.status === 'Terminated';
                const revCompDate = !isCompletedOrTerminated
                  ? getRevisedCompletionDate(
                      currentProject.startDate,
                      currentProject.origDays,
                      currentProject.eotDays || 0,
                      currentProject.interimEotDays || 0
                    )
                  : null;
                let daysLeft: number | null = null;
                if (revCompDate) {
                  const todayStart = new Date();
                  todayStart.setHours(0, 0, 0, 0);
                  const compDayStart = new Date(revCompDate);
                  compDayStart.setHours(0, 0, 0, 0);
                  const diff = Math.round((compDayStart.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24));
                  if (diff >= 0 && diff <= 30) {
                    daysLeft = diff;
                  }
                }
                const isUrgent = daysLeft !== null;
                const isCritical = daysLeft !== null && daysLeft <= 7;

                return (
                  <div
                    className={`py-1 px-1.5 border-r border-slate-150 dark:border-slate-800/80 flex flex-col justify-center rounded-lg transition ${
                      isUrgent
                        ? isCritical
                          ? 'bg-rose-50/90 dark:bg-rose-950/30 ring-1 ring-rose-300/70 dark:ring-rose-800/60'
                          : 'bg-amber-50/90 dark:bg-amber-950/30 ring-1 ring-amber-300/70 dark:ring-amber-800/60'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span className="text-[9px] text-slate-400 font-extrabold uppercase block tracking-wider">
                        Revised Completion Date
                      </span>
                      {isUrgent && (
                        <span
                          className={`text-[9px] font-black uppercase px-1.5 py-0.2 rounded flex items-center gap-0.5 ${
                            isCritical
                              ? 'bg-rose-600 text-white'
                              : 'bg-amber-500 text-white'
                          }`}
                        >
                          <Clock className="w-2.5 h-2.5" />
                          <span>{daysLeft === 0 ? 'Due Today' : `${daysLeft}d left`}</span>
                        </span>
                      )}
                    </div>
                    <span className={`text-xs sm:text-sm font-black leading-none ${isCritical ? 'text-rose-600 dark:text-rose-400' : isUrgent ? 'text-amber-700 dark:text-amber-300' : 'text-rose-500'}`}>
                      {getRevisedCompletionDateStr(currentProject.startDate, currentProject.origDays, currentProject.eotDays, currentProject.interimEotDays)}
                    </span>
                    <span className="text-[8px] text-slate-400 block mt-0.5 font-normal leading-tight">
                      Orig Comp ({getOriginalCompletionDateStr(currentProject.startDate, currentProject.origDays)}) + {currentProject.eotDays || 0}d Approved EOT + {currentProject.interimEotDays || 0}d Interim EOT
                    </span>
                  </div>
                );
              })()}
              <div className="py-1 px-1 flex flex-col justify-center">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="text-[9px] text-slate-400 font-extrabold uppercase block tracking-wider">Project Delivery Method</span>
                </div>
                <span className="text-xs sm:text-sm font-black uppercase text-blue-600 dark:text-blue-400 leading-none">
                  {currentProject.contractType === 'DB' ? 'Design-Build (DB)' : 'Design-Bid-Build (DBB)'}
                </span>
              </div>
            </section>

            {/* Collapsible Contract Specifications & Project Information Section above Page Selection */}
            {(() => {
              const savedRegionsRaw = currentProject.regionalStates || currentProject.regionalState;
              const savedRegions = Array.isArray(savedRegionsRaw)
                ? savedRegionsRaw
                : [savedRegionsRaw || 'Sidama'];
              const savedConsultant = (currentProject.supervisionConsultant?.firmName || currentProject.consultant || '').trim();
              const savedUsd = currentProject.enableUsdPayments !== undefined
                ? Boolean(currentProject.enableUsdPayments)
                : Boolean(currentProject.supervisionConsultant?.enableUsdPayments);
              const savedDlpDays = currentProject.dlpDays !== undefined ? currentProject.dlpDays : 365;
              const savedDlpStartDate = (currentProject.dlpStartDate || '').trim();

              const savedRegLengths = currentProject.regionalStateLengths && typeof currentProject.regionalStateLengths === 'object'
                ? currentProject.regionalStateLengths
                : {};
              const isRegionalLengthsDirty = (() => {
                const editIsMulti = editRegionalState.length >= 2;
                const savedIsMulti = savedRegions.length >= 2;
                if (!editIsMulti && !savedIsMulti) return false;
                const allKeys = new Set([
                  ...(editIsMulti ? editRegionalState : []),
                  ...(savedIsMulti ? savedRegions : [])
                ]);
                for (const reg of allKeys) {
                  const eVal = editIsMulti && editRegionalState.includes(reg) ? (Number(editRegionalStateLengths[reg]) || 0) : 0;
                  const sVal = savedIsMulti && savedRegions.includes(reg) ? (Number(savedRegLengths[reg]) || 0) : 0;
                  const eHas = editIsMulti && editRegionalState.includes(reg) && editRegionalStateLengths[reg] !== undefined;
                  const sHas = savedIsMulti && savedRegions.includes(reg) && savedRegLengths[reg] !== undefined;
                  if (eHas !== sHas || Math.abs(eVal - sVal) > 0.0001) return true;
                }
                return false;
              })();

              const dossierDirty = {
                name: editProjectName.trim() !== (currentProject.name || '').trim(),
                client: editClient !== (currentProject.client || ''),
                consultant: editConsultant.trim() !== savedConsultant,
                contractor: editContractor !== (currentProject.contractor || ''),
                programDirectorate: editProgramDirectorate !== (currentProject.programDirectorate || 'Southern'),
                pmo: editPmo !== (currentProject.pmo || 'PMO 1'),
                regionalState: [...editRegionalState].sort().join('|') !== [...savedRegions].sort().join('|'),
                regionalStateLengths: isRegionalLengthsDirty,
                signDate: editSignDate !== (currentProject.signDate || ''),
                startDate: editStartDate !== (currentProject.startDate || ''),
                origDays: editOrigDays !== (currentProject.origDays || 0),
                eotDays: editEotDays !== (currentProject.eotDays || 0),
                interimEotDays: editInterimEotDays !== (currentProject.interimEotDays || 0),
                dlpStartDate: editDlpStartDate.trim() !== savedDlpStartDate,
                dlpDays: editDlpDays !== savedDlpDays,
                origAmount: Math.abs((editOrigAmount || 0) - ((currentProject.origAmount || 0) * 1_000_000)) > 0.01,
                provisionalSum: Math.abs((editProvisionalSum || 0) - (currentProject.provisionalSum || 0)) > 0.0001,
                variation: Math.abs((editVariation || 0) - (currentProject.variation || 0)) > 0.01,
                enableUsdPayments: editEnableUsdPayments !== savedUsd,
                lengthKm: Math.abs((editLengthKm || 0) - (currentProject.lengthKm || 0)) > 0.0001,
                classification: editClassification !== (currentProject.classification || ''),
                contractType: editContractType !== (currentProject.contractType || 'DBB'),
                fidicContractType: (editFidicContractType || '') !== (currentProject.fidicContractType || ''),
              };

              const pendingChangesCount = Object.values(dossierDirty).filter(Boolean).length;

              const renderPendingBadge = (isPending: boolean, compact = false) => {
                if (!isPending) return null;
                return (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-extrabold uppercase tracking-wider shrink-0 ${
                      compact ? 'px-1.5 py-0.2 text-[7.5px]' : 'px-1.5 py-0.5 text-[8px]'
                    }`}
                    title="Pending local change (not yet saved to database)"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                    <span>Pending Save</span>
                  </span>
                );
              };

              const getEditBoxClass = (isPending: boolean, defaultBorder = 'border-slate-100 dark:border-slate-800', bg = 'bg-slate-50 dark:bg-slate-900/50') =>
                `space-y-1 p-1.5 rounded-lg border transition-colors ${
                  isPending
                    ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-400/90 dark:border-amber-600/80 shadow-2xs'
                    : `${bg} ${defaultBorder}`
                }`;

              return (
            <section className="bg-white dark:bg-slate-850 border border-slate-150 dark:border-slate-800 p-5 rounded-3xl shadow-sm space-y-4 print:hidden">
              <div className="w-full flex flex-wrap justify-between items-center gap-3">
                <div 
                  onClick={() => setIsDossierExpanded(!isDossierExpanded)}
                  className="flex items-center gap-2.5 cursor-pointer select-none"
                  title="Click to toggle details"
                >
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-850 dark:text-zinc-100 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-blue-500 animate-pulse" />
                    <span>📋 Project Information</span>
                  </h3>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    {currentProject.id}
                  </span>
                  {isEditingDossier && (
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 animate-pulse">
                      ✏️ Editing Active
                    </span>
                  )}
                  {pendingChangesCount > 0 && (
                    <span
                      className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700"
                      title="Dossier has unsaved local edits pending database save"
                    >
                      <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                      <span>{pendingChangesCount} Unsaved {pendingChangesCount === 1 ? 'Change' : 'Changes'}</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {/* Expand / Collapse Toggle button (Show Details / Hide Details) */}
                  <button
                    type="button"
                    onClick={() => setIsDossierExpanded(!isDossierExpanded)}
                    className="flex items-center gap-1.5 text-2xs font-extrabold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-3.5 py-1.5 rounded-xl border border-blue-100 dark:border-blue-900/30 transition hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
                    title={isDossierExpanded ? 'Hide Details' : 'Show Details'}
                  >
                    <span className="uppercase">{isDossierExpanded ? 'Hide Details' : 'Show Details'}</span>
                    {isDossierExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {isDossierExpanded && (() => {
                const isIctAdmin = isIctUserAdmin(currentUserObj);
                const isInfoLockedForUser = Boolean(isIctAdmin || (currentProject.isProjectInfoLocked && !isMasterAdminOnly(currentUserObj)));
                const canLock = (currentUserObj.role === 'directorate_admin' || isMasterAdminOnly(currentUserObj));
                const isMaster = canUnlockLocks(currentUserObj);

                return (
                <div className="border-t border-slate-100 dark:border-slate-800/80 pt-4 space-y-4">
                  {/* Governance Lock Status Banner */}
                  {currentProject.isProjectInfoLocked && (
                    <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 p-3.5 rounded-2xl flex items-center justify-between flex-wrap gap-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="p-2 bg-amber-100 dark:bg-amber-900/60 rounded-xl text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                          <Lock className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black uppercase tracking-wide text-amber-900 dark:text-amber-200">
                              Project Information Validated & Locked by Directorate Admin
                            </span>
                            <span className="text-[10px] bg-amber-200 dark:bg-amber-800 text-amber-900 dark:text-amber-100 px-2 py-0.2 rounded-full font-mono font-bold">
                              Interim EOT Accessible
                            </span>
                          </div>
                          <p className="text-[11px] text-amber-800 dark:text-amber-300/90 mt-0.5">
                            Locked by <strong className="font-bold">{currentProject.projectInfoLockedBy || 'Directorate Admin'}</strong>{currentProject.projectInfoLockedAt ? ` on ${new Date(currentProject.projectInfoLockedAt).toLocaleDateString()}` : ''}. All project parameters are locked against modification and deletion except Interim EOT. Unlocking & reverting is restricted exclusively to Master Admin.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {isMaster ? (
                          <button
                            type="button"
                            onClick={handleUnlockProjectInfo}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-amber-600 to-rose-600 hover:from-amber-700 hover:to-rose-700 text-white rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer shadow-xs transition"
                            title="Master Admin exclusive privilege: Revert / Unlock Project Information validation"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Unlock / Revert Lock</span>
                          </button>
                        ) : (
                          <span className="text-[10px] font-mono text-amber-700 dark:text-amber-400 bg-white/80 dark:bg-slate-900/60 px-2.5 py-1 rounded-lg border border-amber-200 dark:border-amber-800 font-semibold">
                            🔒 Master Admin Revert Only
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Top Action Bar INSIDE expanded details only */}
                  <div className="bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-emerald-500/10 border border-blue-200 dark:border-blue-900/60 rounded-2xl p-3 flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      {isEditingDossier ? (
                        <>
                          <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span className="text-xs text-blue-950 dark:text-blue-200 font-bold">
                            {isInfoLockedForUser
                              ? '🔒 Locked by Directorate Admin: Only Interim EOT (INT. EOT) is editable and can be saved.'
                              : 'Editing Mode Active: Modify project parameters below, then click "Save Project Information".'}
                          </span>
                        </>
                      ) : (
                        <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 font-medium">
                          <FolderOpen className="w-4 h-4 text-blue-500" />
                          <span>Comprehensive Project Dossier & Contract Framework</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {/* Directorate Admin / Master Admin Lock Button */}
                      {!currentProject.isProjectInfoLocked && canLock && (
                        <button
                          type="button"
                          onClick={handleLockProjectInfo}
                          className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wide bg-gradient-to-r from-slate-800 to-slate-950 hover:from-black hover:to-slate-900 text-amber-300 px-3.5 py-1.5 rounded-xl shadow-xs transition cursor-pointer border border-amber-400/40"
                          title="Directorate Admin: Validate and lock project information against editing (Interim EOT remains accessible)"
                        >
                          <Lock className="w-3.5 h-3.5 text-amber-400" />
                          <span>Validate & Lock Project Info</span>
                        </button>
                      )}

                      {!isIctAdmin && (!isEditingDossier ? (
                        <button
                          type="button"
                          onClick={() => setIsEditingDossier(true)}
                          className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wide bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white px-4 py-1.5 rounded-xl shadow-xs transition cursor-pointer border border-blue-500/30"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>
                            {isInfoLockedForUser ? 'Edit Interim EOT' : 'Edit Project Information'}
                          </span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingDossier(false);
                              resetDossierEditFields(currentProject);
                            }}
                            className="text-xs font-bold uppercase bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 px-3 py-1.5 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveDossier}
                            className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wide bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1.5 rounded-lg shadow-xs transition cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>
                              {isInfoLockedForUser ? 'Save Interim EOT' : 'Save Project Information'}
                            </span>
                            {pendingChangesCount > 0 && (
                              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 font-black text-[9px]">
                                {pendingChangesCount}
                              </span>
                            )}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {!isEditingDossier ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-semibold">
                        
                        {/* Section 1: Corporate Stakeholders */}
                        <div className="bg-slate-50/50 dark:bg-slate-900/10 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-2.5">
                          <h4 className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">Project Stakeholders</h4>
                          
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-blue-600 dark:text-blue-400 block font-mono font-bold">PROJECT TITLE</span>
                              {renderPendingBadge(dossierDirty.name, true)}
                            </div>
                            <span className="text-slate-850 dark:text-white block font-black text-xs leading-snug" title={currentProject.name}>{currentProject.name}</span>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-slate-400 block font-mono">CLIENT / EMPLOYER</span>
                              {renderPendingBadge(dossierDirty.client, true)}
                            </div>
                            <span className="text-slate-800 dark:text-zinc-150 block truncate font-bold" title={currentProject.client}>{currentProject.client}</span>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-slate-400 block font-mono">CONSTRUCTION SUPERVISION CONSULTANT</span>
                              <div className="flex items-center gap-1">
                                {renderPendingBadge(dossierDirty.consultant, true)}
                                <span className="text-[8.5px] font-semibold text-emerald-600 dark:text-emerald-400 font-mono flex items-center gap-0.5" title="Bidirectionally linked with Supervision Agreement & Contractual Terms">
                                  🔗 Linked
                                </span>
                              </div>
                            </div>
                            <span className="text-slate-800 dark:text-zinc-150 block truncate font-bold" title={currentProject.supervisionConsultant?.firmName || currentProject.consultant}>
                              {currentProject.supervisionConsultant?.firmName || currentProject.consultant || 'N/A'}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-slate-400 block font-mono">CONTRACTOR</span>
                              {renderPendingBadge(dossierDirty.contractor, true)}
                            </div>
                            <span className="text-slate-800 dark:text-zinc-150 block truncate font-bold" title={currentProject.contractor}>{currentProject.contractor}</span>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-indigo-500 block font-mono font-bold">PROGRAM DIRECTORATE</span>
                              {renderPendingBadge(dossierDirty.programDirectorate, true)}
                            </div>
                            <span className="inline-flex text-[10px] font-extrabold uppercase bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded border border-indigo-100 dark:border-indigo-900/50">
                              {currentProject.programDirectorate || 'Southern'}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-purple-500 block font-mono font-bold">PMO ASSIGNMENT</span>
                              {renderPendingBadge(dossierDirty.pmo, true)}
                            </div>
                            <span className="inline-flex text-[10px] font-extrabold uppercase bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 px-2 py-0.5 rounded border border-purple-100 dark:border-purple-900/50">
                              {currentProject.pmo || 'PMO 1'}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-amber-600 dark:text-amber-400 block font-mono font-bold flex items-center gap-1">
                                🏛️ ETHIOPIAN REGIONAL STATES
                              </span>
                              {renderPendingBadge(dossierDirty.regionalState || dossierDirty.regionalStateLengths, true)}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {(() => {
                                const regs = currentProject.regionalStates || (Array.isArray(currentProject.regionalState) ? currentProject.regionalState : [currentProject.regionalState || 'Sidama']);
                                const regLens = currentProject.regionalStateLengths || {};
                                return regs.map((r, rIdx) => {
                                  const rKm = regs.length >= 2 ? regLens[r] : undefined;
                                  return (
                                    <span key={`view-reg-${r}-${rIdx}`} className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-900/50 shadow-2xs">
                                      <span>🏛️</span>
                                      <span>{r}</span>
                                      {rKm !== undefined && !Number.isNaN(Number(rKm)) && (
                                        <span className="ml-0.5 px-1 py-0.2 rounded bg-amber-200/70 dark:bg-amber-900/70 text-amber-900 dark:text-amber-100 font-mono text-[9px] font-black">
                                          {Number(rKm).toFixed(2)} Km
                                        </span>
                                      )}
                                    </span>
                                  );
                                });
                              })()}
                            </div>
                          </div>
                        </div>

                        {/* Section 2: Temporal Calendar Milestones */}
                        <div className="bg-slate-50/50 dark:bg-slate-900/10 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-2.5">
                          <h4 className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">Milestones & Durations</h4>
                          
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-slate-400 block font-mono">CONTRACT SIGNING DATE</span>
                              {renderPendingBadge(dossierDirty.signDate, true)}
                            </div>
                            <span className="text-slate-800 dark:text-zinc-150 block font-mono font-bold">{formatDateStr(currentProject.signDate)}</span>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-slate-400 block font-mono">COMMENCEMENT DATE</span>
                              {renderPendingBadge(dossierDirty.startDate, true)}
                            </div>
                            <span className="text-slate-800 dark:text-zinc-150 block font-mono font-bold">{formatDateStr(currentProject.startDate)}</span>
                          </div>

                          <div className="grid grid-cols-3 gap-1 pt-0.5">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1">
                                <span className="text-[8px] text-slate-400 block font-mono">ORIGINAL DAYS</span>
                                {dossierDirty.origDays && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" title="Unsaved local change" />}
                              </div>
                              <span className="text-slate-800 dark:text-zinc-200 block font-mono font-bold text-2xs">{currentProject.origDays} Days</span>
                            </div>
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1">
                                <span className="text-[8px] text-slate-400 block font-mono">APPROVED EOT</span>
                                {dossierDirty.eotDays && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" title="Unsaved local change" />}
                              </div>
                              <span className="text-rose-500 block font-mono font-extrabold text-2xs">+{currentProject.eotDays || 0} Days</span>
                            </div>
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1">
                                <span className="text-[8px] text-slate-400 block font-mono">INTERIM EOT</span>
                                {dossierDirty.interimEotDays && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" title="Unsaved local change" />}
                              </div>
                              <span className="text-amber-500 dark:text-amber-400 block font-mono font-extrabold text-2xs">+{currentProject.interimEotDays || 0} Days</span>
                            </div>
                          </div>

                          <div className="space-y-1 border-t border-dashed border-slate-200 dark:border-slate-800 pt-2.5 mt-2.5">
                            <span className="text-[9px] text-slate-400 block font-sans font-bold">Original Completion Date</span>
                            <span className="text-slate-800 dark:text-zinc-200 block font-mono font-bold text-2xs">
                              {getOriginalCompletionDateStr(currentProject.startDate, currentProject.origDays)}
                            </span>
                            <span className="text-[8px] text-slate-400 block font-sans font-normal mt-0.5">
                              Commencement + {currentProject.origDays || 0}d Orig - 1d
                            </span>
                          </div>

                          <div className="space-y-1 border-t border-dashed border-slate-200 dark:border-slate-800 pt-2.5 mt-2.5">
                            <span className="text-[9px] text-slate-400 block font-sans font-bold">Revised Completion Date</span>
                            <span className="text-rose-500 block font-mono font-black text-2xs">
                              {getRevisedCompletionDateStr(currentProject.startDate, currentProject.origDays, currentProject.eotDays, currentProject.interimEotDays)}
                            </span>
                            <span className="text-[8px] text-slate-400 block font-sans font-bold mt-0.5">
                              Orig Completion + {currentProject.eotDays || 0}d Approved EOT + {currentProject.interimEotDays || 0}d Interim EOT
                            </span>
                          </div>

                          {/* Defect Liability Period (DLP) Information in View Mode - ONLY shown for Completed projects */}
                          {(currentProject.status === 'Completed' || currentProject.status === 'Completed and Closed') && (() => {
                            const curDlp = getProjectDlpInfo(currentProject);
                            return (
                              <div 
                                onClick={() => {
                                  setDlpModalInitialTabDossier('list');
                                  setIsDlpDefectModalOpenDossier(true);
                                }}
                                className="space-y-1.5 border-t border-dashed border-slate-200 dark:border-slate-800 pt-2.5 mt-2.5 cursor-pointer hover:bg-slate-50/50 dark:hover:bg-slate-900/30 p-1.5 rounded-lg transition"
                                title="Click to view real-time DLP countdown clock, full details, and log defects"
                              >
                                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                                  <span className="text-[9px] text-emerald-600 dark:text-emerald-400 block font-mono font-bold flex items-center gap-1">
                                    <span>DEFECT LIABILITY PERIOD (DLP)</span>
                                    {(currentProject.dlpDefects || []).length > 0 && (
                                      <span className="bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 px-1 py-0.2 rounded text-[7.5px] font-extrabold">
                                        {(currentProject.dlpDefects || []).length} Defects
                                      </span>
                                    )}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    {!isProjectClosed(currentProject.status) && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setDlpModalInitialTabDossier('add');
                                          setIsDlpDefectModalOpenDossier(true);
                                        }}
                                        className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[8.5px] font-bold flex items-center gap-0.5 cursor-pointer"
                                        title="Log a new DLP defect"
                                      >
                                        + Log Defect
                                      </button>
                                    )}
                                    <span className={`text-[8.5px] font-mono font-bold px-1.5 py-0.2 rounded ${
                                      curDlp.isCountingDown
                                        ? (curDlp.isExpired
                                            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                                            : curDlp.isNearExpiry
                                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800 animate-pulse'
                                              : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800')
                                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                    }`}>
                                      {curDlp.isCountingDown ? curDlp.countdownText : `${curDlp.dlpDays} Days (Standby)`}
                                    </span>
                                  </div>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5 text-2xs font-mono">
                                  <div className="bg-slate-50 dark:bg-slate-900/60 p-1.5 rounded border border-slate-100 dark:border-slate-800">
                                    <span className="text-[7.5px] text-slate-400 block uppercase font-mono">DLP Duration</span>
                                    <span className="text-slate-800 dark:text-zinc-200 font-bold block">{curDlp.dlpDays} Calendar Days</span>
                                  </div>
                                  <div className="bg-slate-50 dark:bg-slate-900/60 p-1.5 rounded border border-slate-100 dark:border-slate-800">
                                    <span className="text-[7.5px] text-slate-400 block uppercase font-mono">Assigned Start Date</span>
                                    <span className="text-slate-800 dark:text-zinc-200 font-bold block truncate" title={currentProject.dlpStartDate || currentProject.completionDate || 'Not Assigned'}>
                                      {currentProject.dlpStartDate || (currentProject.completionDate ? `${currentProject.completionDate}` : 'Not Assigned')}
                                    </span>
                                  </div>
                                </div>
                                {curDlp.isCountingDown && (
                                  <div className="bg-emerald-50/60 dark:bg-emerald-950/30 p-1.5 rounded border border-emerald-100 dark:border-emerald-900/40 text-[8.5px] space-y-1">
                                    <div className="flex justify-between items-center text-emerald-800 dark:text-emerald-300 font-mono font-bold">
                                      <span>{curDlp.daysRemaining}d {curDlp.hoursRemaining}h {curDlp.minutesRemaining}m Remaining</span>
                                      <span className="underline font-bold text-emerald-600 dark:text-emerald-400">View & Report Defects →</span>
                                    </div>
                                    <div className="w-full bg-emerald-200/50 dark:bg-emerald-900/50 h-1.5 rounded-full overflow-hidden">
                                      <motion.div
                                        initial={{ width: 0 }}
                                        whileInView={{ width: `${curDlp.elapsedPct}%` }}
                                        viewport={{ once: true }}
                                        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                                        className="h-full bg-emerald-500 rounded-full"
                                      />
                                    </div>
                                    <span className="text-[8px] text-slate-500 dark:text-slate-400 block leading-tight font-sans">
                                      {curDlp.alertMessage}
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>

                        {/* Section 3: Value Outlay Structure */}
                        <div className="bg-slate-50/50 dark:bg-slate-900/10 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <h4 className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">Financial Cost Outlay</h4>
                            <button
                              type="button"
                              onClick={() => setCostDisplayMode(prev => prev === 'birr' ? 'million' : 'birr')}
                              className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800 cursor-pointer"
                              title="Toggle between Full Birr (Br) and Millions (M. Birr)"
                            >
                              {costDisplayMode === 'birr' ? 'View M. Birr' : 'View Full Br'}
                            </button>
                          </div>
                          
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-slate-400 block font-sans font-bold">
                                {costDisplayMode === 'million' ? 'ORIGINAL COST (M. Birr)' : 'Original Contract Amount (Br)'}
                              </span>
                              {renderPendingBadge(dossierDirty.origAmount, true)}
                            </div>
                            <span className="text-slate-850 dark:text-white block font-mono font-black text-2xs">
                              {costDisplayMode === 'million' ? (
                                <span>{currentProject.origAmount || 0} <span className="text-[9px] font-normal text-slate-500">M. Birr</span></span>
                              ) : (
                                <AnimatedCounter value={currentProject.origAmount * 1_000_000} prefix="Br. " />
                              )}
                            </span>
                            {costDisplayMode === 'million' && (
                              <span className="text-[8px] text-slate-400 block font-sans">Total Millions ETB</span>
                            )}
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-slate-400 block font-sans font-bold">Approved Variations</span>
                              {renderPendingBadge(dossierDirty.variation, true)}
                            </div>
                            <span className="text-emerald-600 dark:text-emerald-400 block font-mono font-black text-2xs bg-emerald-50 dark:bg-emerald-950/20 px-1 py-0.5 rounded max-w-max">
                              <AnimatedCounter value={currentProject.variation || 0} prefix="Br. " />
                            </span>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[9px] text-slate-400 block font-sans font-bold">Cost Claim (Approved)</span>
                            <span className="text-rose-600 dark:text-rose-400 block font-mono font-black text-2xs bg-rose-50 dark:bg-rose-950/20 px-1 py-0.5 rounded max-w-max">
                              <AnimatedCounter value={getApprovedClaimsCostSum(currentProject)} prefix="Br. " />
                            </span>
                          </div>

                          <div className="space-y-1 border-t border-dashed border-slate-200 dark:border-slate-800 pt-2.5 mt-2.5">
                            <span className="text-[9px] text-slate-400 block font-sans font-bold">Revised Contract Amount</span>
                            <span className="text-emerald-600 dark:text-emerald-400 block font-mono font-black text-2xs">
                              <AnimatedCounter value={(currentProject.origAmount * 1_000_000) + (currentProject.variation || 0) + getApprovedClaimsCostSum(currentProject)} prefix="Br. " />
                            </span>
                            <span className="text-[8px] text-slate-400 block font-sans font-normal mt-0.5">Calculating Original Contract Amount plus Approved Variations and Cost Claims</span>
                          </div>

                          <div className="space-y-1 border-t border-dashed border-slate-200 dark:border-slate-800 pt-2 mt-2">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-slate-400 block font-mono">CURRENCY REMUNERATION</span>
                              {renderPendingBadge(dossierDirty.enableUsdPayments, true)}
                            </div>
                            <span className={`inline-flex items-center gap-1 font-bold text-[10px] px-2 py-0.5 rounded-md ${
                              (currentProject.enableUsdPayments !== undefined ? currentProject.enableUsdPayments : currentProject.supervisionConsultant?.enableUsdPayments)
                                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                            }`}>
                              {(currentProject.enableUsdPayments !== undefined ? currentProject.enableUsdPayments : currentProject.supervisionConsultant?.enableUsdPayments)
                                ? '💵 Dual (ETB + USD)'
                                : '🇪🇹 ETB Only'}
                            </span>
                          </div>
                        </div>

                        {/* Section 4: Physical Parameters */}
                        <div className="bg-slate-50/50 dark:bg-slate-900/10 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-2.5">
                          <h4 className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">Physical & Legal Framework</h4>
                          
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-slate-400 block font-mono">TOTAL SECTION LENGTH</span>
                              {renderPendingBadge(dossierDirty.lengthKm || dossierDirty.regionalStateLengths, true)}
                            </div>
                            <span className="text-slate-850 dark:text-white block font-mono font-bold text-xs">{currentProject.lengthKm ? currentProject.lengthKm.toFixed(2) : '0.00'} Km</span>
                            {(() => {
                              const viewRegs = currentProject.regionalStates || (Array.isArray(currentProject.regionalState) ? currentProject.regionalState : [currentProject.regionalState || 'Sidama']);
                              if (viewRegs.length < 2) return null;
                              const viewLens = currentProject.regionalStateLengths || {};
                              return (
                                <div className="mt-1.5 pt-1.5 border-t border-dashed border-slate-200 dark:border-slate-700/70 space-y-1">
                                  <span className="text-[8px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 block">
                                    Length by Regional State ({viewRegs.length} Regions)
                                  </span>
                                  <div className="grid grid-cols-1 gap-1">
                                    {viewRegs.map((reg, idx) => {
                                      const val = viewLens[reg];
                                      return (
                                        <div key={`view-reg-len-${reg}-${idx}`} className="flex items-center justify-between text-[10px] bg-white dark:bg-slate-800/70 px-2 py-0.5 rounded border border-slate-200/70 dark:border-slate-700/70">
                                          <span className="font-bold text-slate-700 dark:text-slate-300 truncate">{reg}</span>
                                          <span className={`font-mono font-bold ${val !== undefined ? 'text-amber-700 dark:text-amber-300' : 'text-slate-400 italic'}`}>
                                            {val !== undefined ? `${Number(val).toFixed(2)} Km` : 'Not specified'}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })()}
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[9px] text-slate-400 block font-mono">ROAD WAY CLASSIFICATION</span>
                              {renderPendingBadge(dossierDirty.classification, true)}
                            </div>
                            <span className="text-slate-800 dark:text-zinc-150 block truncate font-bold" title={currentProject.classification}>{currentProject.classification}</span>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <span className="text-[9px] text-slate-400 block font-sans font-bold">Project Delivery & FIDIC Contract</span>
                              {renderPendingBadge(dossierDirty.contractType || dossierDirty.fidicContractType, true)}
                            </div>
                            <span className="text-blue-600 dark:text-blue-400 block font-bold">
                              {currentProject.contractType === 'DB'
                                ? 'Design-Build (DB)'
                                : currentProject.contractType === 'DBB'
                                  ? 'Design-Bid-Build (DBB)'
                                  : currentProject.contractType === 'EPC'
                                    ? 'EPC / Turnkey'
                                    : currentProject.contractType === 'BOOT'
                                      ? 'BOOT / PPP'
                                      : currentProject.contractType === 'ItemRate'
                                        ? 'Item Rate Contract'
                                        : currentProject.contractType || 'Design-Bid-Build (DBB)'}
                            </span>
                            <span className="text-slate-800 dark:text-zinc-150 block text-[11px] font-bold mt-1">
                              📕 {currentProject.fidicContractType || getFidicOptions(currentProject.contractType)[0]}
                            </span>
                          </div>
                        </div>

                      </div>

                      {/* Bottom Quick Action in View Mode */}
                      <div className="flex justify-end pt-2">
                        <button
                          type="button"
                          onClick={() => setIsEditingDossier(true)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/80 border border-blue-200 dark:border-blue-900/60 px-3.5 py-1.5 rounded-xl text-blue-600 dark:text-blue-400 transition cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit Project Information</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {isInfoLockedForUser && (
                        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 p-3 rounded-xl flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200 font-bold">
                          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>
                            🔒 Project Information is validated and locked by Directorate Admin. All fields below are read-only except <strong className="underline text-amber-950 dark:text-amber-100">Interim EOT (INT. EOT)</strong>. Only Master Admin can unlock or revert changes.
                          </span>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        
                        {/* Section 1 Edit: Corporate Stakeholders & Project Identification */}
                        <div className="bg-blue-50/10 dark:bg-slate-900/20 p-3.5 rounded-2xl border border-blue-150/20 dark:border-blue-900/40 space-y-3">
                          <h4 className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wide">Project Stakeholders & Identity</h4>
                          
                          <div className={getEditBoxClass(dossierDirty.name)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-blue-600 dark:text-blue-400 block font-mono font-bold">PROJECT TITLE / NAME</label>
                              {renderPendingBadge(dossierDirty.name)}
                            </div>
                            <input
                              type="text"
                              value={editProjectName}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditProjectName(e.target.value)}
                              placeholder="Project title..."
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1.5 rounded-lg text-slate-850 dark:text-zinc-100 outline-none focus:border-blue-500 focus:ring-1 font-bold text-xs ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            />
                          </div>

                          <div className={getEditBoxClass(dossierDirty.client)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-slate-400 block font-mono">CLIENT / EMPLOYER</label>
                              {renderPendingBadge(dossierDirty.client)}
                            </div>
                            <input
                              type="text"
                              value={editClient}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditClient(e.target.value)}
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1.5 rounded-lg text-slate-850 dark:text-zinc-100 outline-none focus:border-blue-500 focus:ring-1 ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            />
                          </div>

                          <div className={getEditBoxClass(dossierDirty.consultant)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-slate-400 block font-mono">CONSTRUCTION SUPERVISION CONSULTANT</label>
                              <div className="flex items-center gap-1">
                                {renderPendingBadge(dossierDirty.consultant)}
                                <span className="text-[8.5px] font-mono text-emerald-600 dark:text-emerald-400">🔗 Syncs with Agreement</span>
                              </div>
                            </div>
                            <input
                              type="text"
                              value={editConsultant}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditConsultant(e.target.value)}
                              placeholder="Consulting Firm / Lead Partner Name"
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1.5 rounded-lg text-slate-850 dark:text-zinc-100 outline-none focus:border-blue-500 focus:ring-1 ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            />
                          </div>

                          <div className={getEditBoxClass(dossierDirty.contractor)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-slate-400 block font-mono">CONTRACTOR</label>
                              {renderPendingBadge(dossierDirty.contractor)}
                            </div>
                            <input
                              type="text"
                              value={editContractor}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditContractor(e.target.value)}
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1.5 rounded-lg text-slate-850 dark:text-zinc-100 outline-none focus:border-blue-500 focus:ring-1 ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            />
                          </div>

                          <div className={getEditBoxClass(dossierDirty.programDirectorate)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-indigo-500 block font-mono font-bold">PROGRAM DIRECTORATE</label>
                              {renderPendingBadge(dossierDirty.programDirectorate)}
                            </div>
                            <select
                              value={editProgramDirectorate}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditProgramDirectorate(e.target.value)}
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1.5 rounded-lg text-slate-850 dark:text-zinc-100 outline-none font-bold ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            >
                              {programDirectorates.map((pd, pdIdx) => (
                                <option key={`edit-pd-${pd}-${pdIdx}`} value={pd}>{pd}</option>
                              ))}
                            </select>
                          </div>

                          <div className={getEditBoxClass(dossierDirty.pmo)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-purple-500 block font-mono font-bold">PMO ASSIGNMENT</label>
                              {renderPendingBadge(dossierDirty.pmo)}
                            </div>
                            <select
                              value={editPmo}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditPmo(e.target.value)}
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1.5 rounded-lg text-slate-850 dark:text-zinc-100 outline-none font-bold ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            >
                              {pmos.map((p, pIdx) => (
                                <option key={`edit-pmo-${p}-${pIdx}`} value={p}>{p}</option>
                              ))}
                            </select>
                          </div>

                          <div className={getEditBoxClass(dossierDirty.regionalState || dossierDirty.regionalStateLengths)}>
                            <label className="text-[9px] text-amber-600 dark:text-amber-400 block font-mono font-bold flex items-center justify-between gap-1">
                              <span className="flex items-center gap-1">🏛️ ETHIOPIAN REGIONAL STATES (MULTIPLE SELECT)</span>
                              <div className="flex items-center gap-1">
                                {renderPendingBadge(dossierDirty.regionalState || dossierDirty.regionalStateLengths)}
                                <span className="text-[8px] text-slate-400 font-sans">{editRegionalState.length} selected</span>
                              </div>
                            </label>
                            <div className="max-h-36 overflow-y-auto space-y-1 bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-700">
                              {ETHIOPIAN_REGIONAL_STATES.map((region, rIdx) => {
                                const isChecked = editRegionalState.includes(region);
                                return (
                                  <label key={`edit-reg-chk-${region}-${rIdx}`} className={`flex items-center gap-2 text-[10px] text-slate-700 dark:text-slate-200 p-1 rounded transition select-none ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      disabled={isInfoLockedForUser}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setEditRegionalState([...editRegionalState, region]);
                                        } else {
                                          if (editRegionalState.length > 1) {
                                            const nextRegs = editRegionalState.filter(r => r !== region);
                                            setEditRegionalState(nextRegs);
                                            setEditRegionalStateLengths(prev => {
                                              const next = { ...prev };
                                              delete next[region];
                                              return next;
                                            });
                                          } else {
                                            alert('At least one Ethiopian regional state must be selected.');
                                          }
                                        }
                                      }}
                                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500 w-3.5 h-3.5 cursor-pointer disabled:cursor-not-allowed"
                                    />
                                    <span>🏛️ {region}</span>
                                  </label>
                                );
                              })}
                            </div>

                            {editRegionalState.length >= 2 && (
                              <div className="mt-2 pt-2 border-t border-amber-200/70 dark:border-amber-800/50 space-y-2 bg-amber-50/50 dark:bg-amber-950/20 p-2.5 rounded-lg border border-amber-200/80 dark:border-amber-800/60">
                                <div className="flex flex-wrap items-center justify-between gap-1">
                                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                                    📏 Length per Regional State (Km)
                                  </span>
                                  {(() => {
                                    const allocatedSum = editRegionalState.reduce((acc, reg) => acc + (Number(editRegionalStateLengths[reg]) || 0), 0);
                                    const diff = Math.abs(allocatedSum - (editLengthKm || 0));
                                    const hasAnyValue = editRegionalState.some(reg => editRegionalStateLengths[reg] !== undefined);
                                    if (!hasAnyValue) {
                                      return (
                                        <span className="text-[8px] font-bold text-slate-500 dark:text-slate-400">
                                          Target Total: {(editLengthKm || 0).toFixed(2)} Km
                                        </span>
                                      );
                                    }
                                    return (
                                      <span className={`text-[8px] font-extrabold px-1.5 py-0.5 rounded font-mono ${
                                        diff <= 0.01
                                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                          : 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'
                                      }`}>
                                        Sum: {allocatedSum.toFixed(2)} / {(editLengthKm || 0).toFixed(2)} Km
                                      </span>
                                    );
                                  })()}
                                </div>

                                <div className="space-y-1.5">
                                  {editRegionalState.map((region, idx) => {
                                    const val = editRegionalStateLengths[region];
                                    return (
                                      <div key={`edit-reg-len-${region}-${idx}`} className="flex items-center justify-between gap-2">
                                        <label className="text-[10px] font-bold text-slate-700 dark:text-slate-200 truncate flex-1" title={region}>
                                          🏛️ {region}
                                        </label>
                                        <div className="flex items-center gap-1 w-28 shrink-0">
                                          <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            placeholder="0.00"
                                            disabled={isInfoLockedForUser}
                                            value={val !== undefined ? val : ''}
                                            onChange={(e) => {
                                              const raw = e.target.value;
                                              setEditRegionalStateLengths(prev => {
                                                const next = { ...prev };
                                                if (raw === '') {
                                                  delete next[region];
                                                } else {
                                                  const parsed = parseFloat(raw);
                                                  next[region] = Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;
                                                }
                                                return next;
                                              });
                                            }}
                                            className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1 rounded text-right text-[11px] font-mono font-bold text-slate-850 dark:text-zinc-100 outline-none focus:border-amber-500 ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                                          />
                                          <span className="text-[9px] font-mono font-bold text-slate-400">Km</span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>

                                {(() => {
                                  const allocatedSum = editRegionalState.reduce((acc, reg) => acc + (Number(editRegionalStateLengths[reg]) || 0), 0);
                                  if (!isInfoLockedForUser && allocatedSum > 0 && Math.abs(allocatedSum - (editLengthKm || 0)) > 0.01) {
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => setEditLengthKm(Number(allocatedSum.toFixed(2)))}
                                        className="w-full py-1 px-2 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-400/50 text-[9px] font-extrabold uppercase tracking-wider transition cursor-pointer"
                                      >
                                        ⟳ Sync Total Section Length to {allocatedSum.toFixed(2)} Km
                                      </button>
                                    );
                                  }
                                  return null;
                                })()}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Section 2 Edit: Temporal Calendar Milestones */}
                        <div className="bg-blue-50/10 dark:bg-slate-900/20 p-3.5 rounded-2xl border border-blue-150/20 dark:border-blue-900/40 space-y-3">
                          <h4 className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wide">Milestones & Durations</h4>
                          
                          <div className={getEditBoxClass(dossierDirty.signDate)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-slate-400 block font-mono font-bold">CONTRACT SIGNING DATE</label>
                              {renderPendingBadge(dossierDirty.signDate)}
                            </div>
                            <input
                              type="date"
                              value={editSignDate}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditSignDate(e.target.value)}
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1 text-slate-850 dark:text-zinc-150 outline-none font-mono ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            />
                          </div>

                          <div className={getEditBoxClass(dossierDirty.startDate)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-slate-400 block font-mono font-bold">COMMENCEMENT DATE</label>
                              {renderPendingBadge(dossierDirty.startDate)}
                            </div>
                            <input
                              type="date"
                              value={editStartDate}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditStartDate(e.target.value)}
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1 text-slate-850 dark:text-zinc-150 outline-none font-mono ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 mt-1">
                            <div className={getEditBoxClass(dossierDirty.origDays)}>
                              <div className="flex items-center justify-between gap-0.5">
                                <label className="text-[8px] text-slate-400 block font-mono">ORIG. DAYS</label>
                                {dossierDirty.origDays && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0" title="Pending Save" />}
                              </div>
                              <input
                                type="number"
                                value={editOrigDays}
                                disabled={isInfoLockedForUser}
                                onChange={(e) => setEditOrigDays(parseInt(e.target.value) || 0)}
                                className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-705 text-center py-0.5 rounded font-mono text-slate-850 dark:text-zinc-100 text-2xs outline-none ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                              />
                            </div>
                            <div className={getEditBoxClass(dossierDirty.eotDays)}>
                              <div className="flex items-center justify-between gap-0.5">
                                <label className="text-[8px] text-slate-400 block font-mono">APP. EOT</label>
                                {dossierDirty.eotDays && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0" title="Pending Save" />}
                              </div>
                              <input
                                type="number"
                                value={editEotDays}
                                disabled={isInfoLockedForUser}
                                onChange={(e) => setEditEotDays(parseInt(e.target.value) || 0)}
                                className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-705 text-center py-0.5 rounded font-mono text-slate-850 dark:text-zinc-100 text-2xs outline-none ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                              />
                            </div>
                            <div className={`space-y-1 ${isInfoLockedForUser ? 'bg-amber-50/90 dark:bg-amber-950/70 p-1.5 rounded-lg border-2 border-amber-500 shadow-xs' : dossierDirty.interimEotDays ? 'bg-amber-50/70 dark:bg-amber-950/20 p-1.5 rounded-lg border border-amber-400/90' : 'bg-slate-50 dark:bg-slate-900/50 p-1.5 rounded-lg border border-slate-100 dark:border-slate-800'}`}>
                              <div className="flex items-center justify-between gap-0.5">
                                <label className="text-[8px] text-slate-500 dark:text-slate-300 block font-mono font-bold">INT. EOT</label>
                                <div className="flex items-center gap-0.5">
                                  {dossierDirty.interimEotDays && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0" title="Pending Save" />}
                                  {isInfoLockedForUser && (
                                    <span className="text-[7.5px] font-mono font-black text-amber-700 dark:text-amber-300">
                                      Accessible
                                    </span>
                                  )}
                                </div>
                              </div>
                              <input
                                type="number"
                                value={editInterimEotDays}
                                onChange={(e) => setEditInterimEotDays(parseInt(e.target.value) || 0)}
                                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-705 text-center py-0.5 rounded font-mono text-slate-850 dark:text-zinc-100 font-bold text-2xs outline-none focus:ring-1 focus:ring-amber-500"
                                title="Interim EOT (Days) - Accessible for Directorate Admin even when project is locked"
                              />
                            </div>
                          </div>

                          {/* Defect Liability Period (DLP) Edit Inputs: Start Date & Settings - ONLY shown for Completed projects */}
                          {(currentProject.status === 'Completed' || currentProject.status === 'Completed and Closed') && (
                          <div className={`space-y-2 p-2.5 rounded-xl border ${dossierDirty.dlpStartDate || dossierDirty.dlpDays ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-400/80' : 'bg-emerald-50/30 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-900/50'}`}>
                            <div className="flex items-center justify-between">
                              <label className="text-[9.5px] text-emerald-700 dark:text-emerald-300 block font-mono font-bold">
                                DEFECT LIABILITY PERIOD (DLP SETTINGS)
                              </label>
                              <span className="text-[8px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                                Automated Countdown
                              </span>
                            </div>

                            {/* DLP Start Date Input */}
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <label className="text-[8.5px] font-mono font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                                  <span>Assign DLP Start Date</span>
                                  {renderPendingBadge(dossierDirty.dlpStartDate, true)}
                                </label>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isInfoLockedForUser}
                                    onClick={() => setEditDlpStartDate(new Date().toISOString().split('T')[0])}
                                    className={`text-[7.5px] font-mono px-1.5 py-0.5 rounded border transition ${isInfoLockedForUser ? 'opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-800 text-slate-400' : 'bg-white dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 cursor-pointer'}`}
                                  >
                                    Today
                                  </button>
                                  {currentProject.completionDate && (
                                    <button
                                      type="button"
                                      disabled={isInfoLockedForUser}
                                      onClick={() => setEditDlpStartDate(currentProject.completionDate || '')}
                                      className={`text-[7.5px] font-mono px-1.5 py-0.5 rounded border transition ${isInfoLockedForUser ? 'opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-800 text-slate-400' : 'bg-emerald-100 dark:bg-emerald-900/60 hover:bg-emerald-200 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 cursor-pointer'}`}
                                      title={`Use recorded completion date: ${currentProject.completionDate}`}
                                    >
                                      Use Comp Date
                                    </button>
                                  )}
                                  {editDlpStartDate && (
                                    <button
                                      type="button"
                                      disabled={isInfoLockedForUser}
                                      onClick={() => setEditDlpStartDate('')}
                                      className={`text-[7.5px] font-mono px-1.5 py-0.5 rounded border transition ${isInfoLockedForUser ? 'opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-800 text-slate-400' : 'bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900 cursor-pointer'}`}
                                    >
                                      Clear
                                    </button>
                                  )}
                                </div>
                              </div>
                              <input
                                type="date"
                                value={editDlpStartDate}
                                disabled={isInfoLockedForUser}
                                onChange={(e) => setEditDlpStartDate(e.target.value)}
                                className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1 text-slate-850 dark:text-zinc-150 outline-none font-mono text-xs rounded focus:ring-1 focus:ring-emerald-500 ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                              />
                            </div>

                            {/* DLP Duration in Days Input */}
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <label className="text-[8.5px] font-mono font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                                  <span>DLP Duration (Calendar Days)</span>
                                  {renderPendingBadge(dossierDirty.dlpDays, true)}
                                </label>
                                <span className="text-[8px] font-mono text-slate-400">Settings</span>
                              </div>
                              <div className="relative flex items-center">
                                <input
                                  type="number"
                                  min="0"
                                  value={editDlpDays}
                                  disabled={isInfoLockedForUser}
                                  onChange={(e) => setEditDlpDays(Math.max(0, parseInt(e.target.value) || 0))}
                                  placeholder="e.g. 365"
                                  className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1 text-slate-850 dark:text-zinc-150 outline-none font-mono font-bold text-xs rounded focus:ring-1 focus:ring-emerald-500 ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                                />
                                <span className="absolute right-2 text-[10px] font-mono font-bold text-slate-400 select-none pointer-events-none">
                                  Days
                                </span>
                              </div>
                              {/* Quick Presets */}
                              <div className="flex items-center gap-1 pt-0.5 flex-wrap">
                                {[
                                  { label: '1 Year (365d)', days: 365 },
                                  { label: '2 Years (730d)', days: 730 },
                                  { label: '3 Years (1095d)', days: 1095 },
                                  { label: '548d (1.5 Yrs)', days: 548 }
                                ].map((preset) => (
                                  <button
                                    key={preset.days}
                                    type="button"
                                    disabled={isInfoLockedForUser}
                                    onClick={() => setEditDlpDays(preset.days)}
                                    className={`text-[7.5px] font-mono px-1.5 py-0.5 rounded border transition ${
                                      isInfoLockedForUser
                                        ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-800 text-slate-400'
                                        : editDlpDays === preset.days
                                        ? 'bg-emerald-600 text-white border-emerald-600 font-bold cursor-pointer'
                                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-emerald-400 cursor-pointer'
                                    }`}
                                  >
                                    {preset.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <p className="text-[8px] text-slate-500 dark:text-slate-400 leading-tight">
                              Countdown calculates automatically on the dashboard once a project is Completed and a DLP start date is assigned.
                            </p>
                          </div>
                          )}
                        </div>

                        {/* Section 3 Edit: Value Outlay Structure */}
                        <div className="bg-blue-50/10 dark:bg-slate-900/20 p-3.5 rounded-2xl border border-blue-150/20 dark:border-blue-900/40 space-y-3">
                          <h4 className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wide">Financial Cost Outlay</h4>
                          
                          <div className={getEditBoxClass(dossierDirty.origAmount)} title="Original contract cost in full Birr">
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-slate-400 block font-mono font-bold">Original Contract Amount (Br)</label>
                              <div className="flex items-center gap-1">
                                {renderPendingBadge(dossierDirty.origAmount)}
                                <span className="text-[8px] text-slate-400 font-mono">Insert value in full Birr</span>
                              </div>
                            </div>
                            <input
                              type="number"
                              step="0.01"
                              value={editOrigAmount}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditOrigAmount(parseFloat(e.target.value) || 0)}
                              className={`w-full bg-white dark:bg-slate-900 text-slate-850 dark:text-zinc-100 border border-slate-200 dark:border-slate-700 px-2 py-1 outline-none font-mono font-bold ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            />
                          </div>

                          <div className={getEditBoxClass(dossierDirty.provisionalSum)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-slate-400 block font-mono font-sans">PROVISIONAL SUM (M.)</label>
                              {renderPendingBadge(dossierDirty.provisionalSum)}
                            </div>
                            <input
                              type="number"
                              step="0.01"
                              value={editProvisionalSum}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditProvisionalSum(parseFloat(e.target.value) || 0)}
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1 text-slate-850 dark:text-zinc-150 outline-none font-mono ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            />
                          </div>

                          <div className={getEditBoxClass(dossierDirty.variation)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] block font-sans font-bold text-amber-500 uppercase">
                                APPROVED VARIATIONS (Br.)
                              </label>
                              <div className="flex items-center gap-1">
                                {renderPendingBadge(dossierDirty.variation)}
                                <span className="text-[8px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                                  Accounting Format
                                </span>
                              </div>
                            </div>
                            <div className="relative flex items-center">
                              <span className="absolute left-2.5 text-xs font-mono font-bold text-slate-400 select-none pointer-events-none">
                                Br.
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={editVariationStr}
                                disabled={isInfoLockedForUser}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => {
                                  const rawVal = e.target.value;
                                  setEditVariationStr(rawVal);
                                  const isNegative = rawVal.includes('-') || (rawVal.includes('(') && rawVal.includes(')'));
                                  const cleaned = rawVal.replace(/[^0-9.]/g, '');
                                  const parsed = parseFloat(cleaned);
                                  const numVal = isNaN(parsed) ? 0 : (isNegative ? -parsed : parsed);
                                  setEditVariation(numVal);
                                }}
                                onBlur={() => {
                                  setEditVariationStr(formatAccounting(editVariation, ''));
                                }}
                                className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 pl-8 pr-2 py-1 text-slate-850 dark:text-zinc-150 outline-none font-mono text-xs rounded font-bold ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                                placeholder="0.00"
                              />
                            </div>
                            <span className="text-[8px] text-slate-400 block font-sans">
                              As-is number format in Birr (not in millions).
                            </span>
                          </div>

                          {(() => {
                            const isContractAmountLocked = Boolean(
                              currentProject.isAmountLocked ||
                                currentProject.supervisionConsultant?.isContractLocked ||
                                currentProject.supervisionConsultant?.contractAmountSchedule?.condition1?.isLocked
                            );
                            const isUsdToggleDisabled = isInfoLockedForUser || isContractAmountLocked;
                            return (
                              <div className={`flex items-center justify-between p-2 rounded-lg border ${dossierDirty.enableUsdPayments ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-400/90' : 'bg-blue-50/50 dark:bg-blue-950/30 border-blue-200/60 dark:border-blue-900/40'}`}>
                                <div className="flex flex-col">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[10px] font-bold text-slate-750 dark:text-zinc-150">Foreign Currency (USD) Remuneration</span>
                                    {renderPendingBadge(dossierDirty.enableUsdPayments, true)}
                                    {isContractAmountLocked && (
                                      <span className="inline-flex items-center gap-0.5 text-[9px] font-medium text-amber-700 dark:text-amber-400">
                                        <Lock className="w-2.5 h-2.5 shrink-0" />
                                        <span>Locked with contract amount</span>
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[9px] text-slate-400">
                                    {isContractAmountLocked
                                      ? 'Unlock the Supervision Consultant contract amount to change USD settings'
                                      : 'Enable USD certified columns and foreign invoices'}
                                  </span>
                                </div>
                                <label
                                  className={`relative inline-flex items-center ${isUsdToggleDisabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                                  title={isContractAmountLocked ? 'Locked with contract amount' : undefined}
                                >
                                  <input
                                    type="checkbox"
                                    checked={editEnableUsdPayments}
                                    disabled={isUsdToggleDisabled}
                                    onChange={(e) => {
                                      if (isUsdToggleDisabled) return;
                                      setEditEnableUsdPayments(e.target.checked);
                                    }}
                                    className="sr-only peer"
                                  />
                                  <div className="w-8 h-4 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600 peer-disabled:opacity-60"></div>
                                </label>
                              </div>
                            );
                          })()}
                        </div>

                        {/* Section 4 Edit: Physical Parameters */}
                        <div className="bg-blue-50/10 dark:bg-slate-900/20 p-3.5 rounded-2xl border border-blue-150/20 dark:border-blue-900/40 space-y-3">
                          <h4 className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wide">Physical & Legal Framework</h4>
                          
                          <div className={getEditBoxClass(dossierDirty.lengthKm)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-slate-400 block font-mono">TOTAL SECTION LENGTH (Km)</label>
                              {renderPendingBadge(dossierDirty.lengthKm)}
                            </div>
                            <input
                              type="number"
                              step="0.01"
                              value={editLengthKm}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditLengthKm(parseFloat(e.target.value) || 0)}
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1 text-slate-850 dark:text-zinc-150 outline-none font-mono ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            />
                          </div>

                          <div className={getEditBoxClass(dossierDirty.classification)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-slate-400 block font-mono">ROAD WAY CLASSIFICATION</label>
                              {renderPendingBadge(dossierDirty.classification)}
                            </div>
                            <input
                              type="text"
                              value={editClassification}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditClassification(e.target.value)}
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1.5 rounded-lg text-slate-850 dark:text-zinc-100 outline-none ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            />
                          </div>

                          <div className={getEditBoxClass(dossierDirty.contractType)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-slate-400 block font-mono">ORIGINAL CONTRACT TYPE</label>
                              {renderPendingBadge(dossierDirty.contractType)}
                            </div>
                            <select
                              value={
                                isCustomContractType 
                                  ? 'Other' 
                                  : (['DB', 'DBB', 'EPC', 'BOOT', 'ItemRate'].includes(editContractType) ? editContractType : 'Other')
                              }
                              disabled={isInfoLockedForUser}
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                if (nextVal === 'Other') {
                                  setIsCustomContractType(true);
                                  const customVal = customContractTypeInput || 'Custom Contract';
                                  setEditContractType(customVal);
                                } else {
                                  setIsCustomContractType(false);
                                  setEditContractType(nextVal);
                                  const opts = getFidicOptions(nextVal);
                                  if (!opts.includes(editFidicContractType)) {
                                    setEditFidicContractType(opts[0]);
                                  }
                                }
                              }}
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-705 px-2 py-1 rounded-lg text-slate-850 dark:text-zinc-100 outline-none font-bold ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            >
                              <option value="DB">Design-Build (DB)</option>
                              <option value="DBB">Design-Bid-Build (DBB)</option>
                              <option value="EPC">EPC / Turnkey</option>
                              <option value="BOOT">BOOT / PPP</option>
                              <option value="ItemRate">Item Rate Contract</option>
                              <option value="Other">Other / Add Custom Contract Type...</option>
                            </select>

                            {(isCustomContractType || !['DB', 'DBB', 'EPC', 'BOOT', 'ItemRate'].includes(editContractType)) && (
                              <div className="pt-1 space-y-0.5">
                                <input
                                  type="text"
                                  value={customContractTypeInput}
                                  disabled={isInfoLockedForUser}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setCustomContractTypeInput(val);
                                    setEditContractType(val || 'Custom Contract');
                                  }}
                                  placeholder="Enter custom contract type (e.g. Alliance, Framework...)"
                                  className={`w-full bg-white dark:bg-slate-900 border border-blue-400 dark:border-blue-600 px-2 py-1 rounded-lg text-slate-850 dark:text-zinc-100 outline-none font-bold text-xs ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                                />
                                <span className="text-[8px] text-slate-400 block font-sans">
                                  Specify your custom contract type name.
                                </span>
                              </div>
                            )}
                          </div>

                          <div className={getEditBoxClass(dossierDirty.fidicContractType)}>
                            <div className="flex items-center justify-between gap-1">
                              <label className="text-[9px] text-slate-400 block font-mono">FIDIC CONTRACT TYPE</label>
                              {renderPendingBadge(dossierDirty.fidicContractType)}
                            </div>
                            <select
                              value={editFidicContractType || getFidicOptions(editContractType)[0]}
                              disabled={isInfoLockedForUser}
                              onChange={(e) => setEditFidicContractType(e.target.value)}
                              className={`w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-705 px-2 py-1 rounded-lg text-slate-850 dark:text-zinc-100 outline-none font-bold ${isInfoLockedForUser ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''}`}
                            >
                              {getFidicOptions(editContractType).map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                      </div>

                      {/* Bottom Action Bar in Editing Mode */}
                      <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-3">
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-2">
                          {pendingChangesCount > 0 ? (
                            <>
                              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
                              <span>
                                <strong className="text-amber-700 dark:text-amber-300">{pendingChangesCount} field{pendingChangesCount > 1 ? 's' : ''}</strong> modified locally — click Save Project Information to persist to database.
                              </span>
                            </>
                          ) : (
                            <span>Click Save Project Information to persist your changes to the project baseline and update all reports.</span>
                          )}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingDossier(false);
                              resetDossierEditFields(currentProject);
                            }}
                            className="px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 transition cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveDossier}
                            className="px-4 py-1.5 rounded-xl text-xs font-black uppercase tracking-wide bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>Save Project Information</span>
                            {pendingChangesCount > 0 && (
                              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 font-black text-[9px]">
                                {pendingChangesCount}
                              </span>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                );
              })()}
            </section>
              );
            })()}

            {/* Vertical Page Selection Sidebar + Independently Scrollable Page Content */}
            <div className="flex flex-col md:flex-row items-start gap-4">
              <PageNavigationTabsBar
                activeTab={activeTab}
                onSelectTab={setActiveTab}
                tabs={[
                  { id: 'dash', label: '📊 Dashboard', badgeCount: totalUserPendingApprovals.length },
                  { id: 'seriesEditor', label: '📋 Financial Data' },
                  { id: 'issueLog', label: '🚩 Issue Log' },
                  { id: 'dailyActivities', label: '🚜 Daily Activities' },
                  { id: 'linear', label: '📏 Linear diagram' },
                  { id: 'progressPlanEditor', label: '📈 Progress Comparisons' },
                  { id: 'variationClaim', label: '🚧 Variation & Claim' },
                  { id: 'rowEditor', label: '🛣️ Utilities & ROW' },
                  { id: 'qtyEditor', label: '📐 Quantities log' },
                  { id: 'bonds', label: '🔒 Bonds' },
                  { id: 'kpiEditor', label: '🎯 KPIs' },
                  { id: 'monthly', label: '📅 Monthly Cumulative' },
                  { id: 'workProgram', label: '📅 Work Program CPM' },
                  { id: 'resourceMobilization', label: '🚚 Logistics & Resources' },
                  { id: 'risks', label: '⚠️ Project Risks' },
                  { id: 'consultant', label: '👔 Supervision Consultant' },
                  { id: 'submittalLog', label: '📋 Submittal Log' },
                  /* { id: 'workspace', label: '☁️ Workspace' }, */
                  { id: 'evm', label: '💹 EVM' },
                  { id: 'analysis', label: '📊 Comprehensive analysis' },
                  { id: 'documentation', label: '📁 Documentation' },
                  { id: 'history', label: '📜 History' },
                  { id: 'settings', label: '⚙️ Settings' }
                ].filter((tab) => canUserViewPage(currentUserObj, tab.id))}
              />

              {/* Tab Views Swappers */}
              <div
                ref={tabContentScrollRef}
                className={`tab-page-container flex-1 min-w-0 w-full overflow-x-hidden md:max-h-[calc(100vh-2.5rem)] md:overflow-y-auto md:pr-1.5 ${activeTab !== 'dash' && activeTab !== 'history' ? 'unified-page-containers' : ''} ${activeTab === 'dash' ? "space-y-0" : "space-y-4"}`}
              >
              {!canUserViewPage(currentUserObj, activeTab) ? (
                <div className="bg-white dark:bg-slate-800 p-8 sm:p-12 rounded-2xl border border-slate-200 dark:border-slate-700/60 text-center space-y-4 my-8 shadow-sm">
                  <div className="w-16 h-16 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-2xl flex items-center justify-center mx-auto text-2xl font-black shadow-xs">
                    🔒
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-lg font-black text-slate-850 dark:text-zinc-100 uppercase tracking-tight">
                      Page Access Restricted
                    </h3>
                    <p className="text-xs text-slate-500 max-w-md mx-auto font-medium">
                      Your account is restricted to assigned pages only. You are not authorized to view or edit page "{activeTab}".
                    </p>
                  </div>
                  {currentUserObj?.assignedPages && currentUserObj.assignedPages.length > 0 && (
                    <button
                      onClick={() => {
                        const firstPage = currentUserObj.assignedPages?.[0];
                        if (firstPage) setActiveTab(firstPage);
                      }}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition shadow-sm cursor-pointer"
                    >
                      Go to My Assigned Page
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Project Life Cycle Closed Notice Banner */}
                  {isProjectClosed(currentProject.status) && (() => {
                    const isTerm = currentProject.status === 'Terminated and Closed' || currentProject.status === 'Terminated';
                    const isArchived = currentProject.status === 'Archived';
                    return (
                      <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-4 py-3 border rounded-2xl text-[12px] font-semibold shadow-sm ${
                        isArchived
                          ? 'bg-gradient-to-r from-slate-800/10 via-slate-800/5 to-slate-700/10 dark:from-slate-900/40 dark:via-slate-800/20 dark:to-slate-900/40 border-slate-300 dark:border-slate-700 text-slate-850 dark:text-slate-200'
                          : isTerm 
                          ? 'bg-gradient-to-r from-rose-900/10 via-rose-850/5 to-amber-900/10 dark:from-rose-950/40 dark:via-rose-900/20 dark:to-amber-950/40 border-rose-300 dark:border-rose-800/60 text-rose-950 dark:text-rose-200'
                          : 'bg-gradient-to-r from-emerald-900/10 via-emerald-850/5 to-teal-900/10 dark:from-emerald-950/40 dark:via-emerald-900/20 dark:to-teal-950/40 border-emerald-300 dark:border-emerald-800/60 text-emerald-950 dark:text-emerald-200'
                      }`}>
                        <div className="flex items-center gap-3">
                          <div className={`w-8 h-8 rounded-xl text-white flex items-center justify-center shrink-0 shadow-xs ${
                            isArchived ? 'bg-slate-700 dark:bg-slate-600' : isTerm ? 'bg-rose-600 dark:bg-rose-500' : 'bg-emerald-600 dark:bg-emerald-500'
                          }`}>
                            {isArchived ? <Archive className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                          </div>
                          <div>
                            <div className={`font-black flex items-center gap-2 ${
                              isArchived ? 'text-slate-900 dark:text-slate-100' : isTerm ? 'text-rose-900 dark:text-rose-200' : 'text-emerald-900 dark:text-emerald-200'
                            }`}>
                              <span>PROJECT LIFE CYCLE {isArchived ? 'ARCHIVED' : isTerm ? 'TERMINATED' : 'COMPLETED'} & CLOSED</span>
                              <span className={`text-[10px] uppercase font-extrabold px-2 py-0.5 rounded-md border ${
                                isArchived
                                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                                  : isTerm 
                                  ? 'bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-700'
                                  : 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700'
                              }`}>
                                🔒 {isArchived ? 'Historical Archive' : 'Data Entry Frozen'}
                              </span>
                            </div>
                            <div className={`text-[11px] font-normal ${
                              isArchived ? 'text-slate-600 dark:text-slate-400' : isTerm ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                            }`}>
                              {isArchived
                                ? "All historical project records and evaluation metrics are preserved in read-only archive mode. Only the Counterpart Project Manager (CPM) Admin and Master Admin can change this project's life cycle."
                                : "All data entry is permanently locked in read-only mode. All last evaluation values remain visible on all pages. Only the Counterpart Project Manager (CPM) Admin and Master Admin can change this project's life cycle."
                              }
                            </div>
                          </div>
                        </div>
                        <div className={`text-[10px] font-extrabold px-3 py-1 bg-white/90 dark:bg-slate-900/90 rounded-xl border shrink-0 ${
                          isArchived
                            ? 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                            : isTerm 
                            ? 'border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                            : 'border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                        }`}>
                          Status: {currentProject.status || 'Completed and Closed'}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Governance & Page Editing Permission Status Banner (Only shown when page is read-only) */}
                  {currentUserObj && !canUserEditPage(currentUserObj, activeTab) && (
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl text-[11px] font-semibold shadow-xs">
                      <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                        <span className="text-xs">🔒</span>
                        <span>
                          <strong>Page Scope:</strong>{' '}
                          <span className="text-rose-600 dark:text-rose-400 font-extrabold">
                            {isIctUserAdmin(currentUserObj)
                              ? 'ICT User Admin — Read-Only for Data (Unlock & User Management Enabled)'
                              : 'Read-Only Mode (Admin has not assigned page editing permission)'}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-[10px] font-extrabold">
                        {currentUserObj.assignedPages && currentUserObj.assignedPages.length > 0 && (
                          <span className="bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-lg border border-blue-100 dark:border-blue-900/40">
                            📑 {currentUserObj.assignedPages.length} Pages Assigned
                          </span>
                        )}
                        <span className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 uppercase">
                          User: {currentUserObj.username} ({currentUserObj.role})
                        </span>
                      </div>
                    </div>
                  )}
              {activeTab === 'dash' && (
                <DashboardView
                  project={currentProject}
                  currentUserObj={currentUserObj}
                  onSetPhysical={(val) => handleProjectUpdate({ physicalProgress: val }, 'Physical Progress')}
                  onUploadImage={(fileData) => {
                    const latestProj = currentProjectRef.current || currentProject;
                    const existing = Array.isArray(latestProj.images)
                      ? latestProj.images.filter((img) => (typeof img === 'string' ? img.trim().length > 0 : Boolean(img)))
                      : [];
                    const imgs = [...existing, fileData];
                    if (currentProjectRef.current) {
                      currentProjectRef.current = { ...latestProj, images: imgs };
                    }
                    handleProjectUpdate({ images: imgs }, 'Field photo attachment Uploaded');
                  }}
                  onUploadImages={(filesData) => {
                    const latestProj = currentProjectRef.current || currentProject;
                    const existing = Array.isArray(latestProj.images)
                      ? latestProj.images.filter((img) => (typeof img === 'string' ? img.trim().length > 0 : Boolean(img)))
                      : [];
                    const imgs = [...existing, ...filesData];
                    if (currentProjectRef.current) {
                      currentProjectRef.current = { ...latestProj, images: imgs };
                    }
                    handleProjectUpdate({ images: imgs }, `Field photo attachment Uploaded (${filesData.length})`);
                  }}
                  onRemoveImage={(idx) => {
                    const latestProj = currentProjectRef.current || currentProject;
                    const imgs = (latestProj.images || []).filter((_, i) => i !== idx);
                    if (currentProjectRef.current) {
                      currentProjectRef.current = { ...latestProj, images: imgs };
                    }
                    handleProjectUpdate({ images: imgs }, 'Field photo attachment deleted');
                  }}
                  onClearImages={() => {
                    if (currentProjectRef.current) {
                      currentProjectRef.current = { ...currentProjectRef.current, images: [] };
                    }
                    handleProjectUpdate({ images: [] }, 'Cleared Field photo Gallery');
                  }}
                  onProjectUpdate={handleProjectUpdate}
                  onSwitchTab={setActiveTab}
                  onDeleteProject={handleDeleteProject}
                  onUpdateProjectStatus={handleUpdateProjectStatus}
                />
              )}

              {activeTab === 'variationClaim' && (
                <VariationAndClaimView
                  project={currentProject}
                  onProjectUpdate={handleProjectUpdate}
                  currentUserObj={currentUserObj}
                />
              )}

              {activeTab === 'kpiEditor' && (
                <KpiEditorView
                  project={currentProject}
                  currentUserObj={currentUserObj}
                  onUpdateKpi={(updatedKpi) => handleProjectUpdate({ kpiAllocated: updatedKpi }, 'KPI Audit scorecard modified')}
                  onProjectUpdate={handleProjectUpdate}
                  standardRiskWeights={standardRiskWeights}
                  onUpdateStandardRiskWeights={handleUpdateStandardRiskWeights}
                />
              )}

              {activeTab === 'seriesEditor' && (
                <SeriesEditorView
                  project={currentProject}
                  isApprover={Boolean(currentUserObj && isProjectApprover(currentUserObj, currentProject.id, currentProject))}
                  onUpdateSeries={(series, provisionalSum) => {
                    const updateObj: Partial<Project> = { series };
                    if (provisionalSum !== undefined) updateObj.provisionalSum = provisionalSum;
                    handleProjectUpdate(updateObj, 'BOQ Division Series modified');
                  }}
                  onProjectUpdate={handleProjectUpdate}
                  onUpdateFinance={(payment, annual, ipcTracker, usdExchangeRate) => handleProjectUpdate({ payment, annual, ipcTracker, usdExchangeRate }, 'Financial schedules Updated')}
                />
              )}

              {activeTab === 'monthly' && (
                <MonthlyScurveView
                  project={currentProject}
                  currentUser={currentUserObj}
                  isReadonly={!canUserEditPage(currentUserObj, 'monthly')}
                  onProjectUpdate={handleProjectUpdate}
                  onUpdateMonthly={(monthly) => handleProjectUpdate({ monthly }, 'Cumulative S-Curve records Updated')}
                  onUpdateEfyPlans={(efyPlans, desc) => {
                    const progressPatch = buildProjectUpdatesFromEfyPlans(currentProject, efyPlans);
                    handleProjectUpdate(
                      { efyPlans, ...(progressPatch || {}) },
                      desc || 'Updated EFY Annual Plan Schedule'
                    );
                  }}
                />
              )}

              {activeTab === 'progressPlanEditor' && (
                <ProgressPlanView
                  project={currentProject}
                  onUpdateProject={handleProjectUpdate}
                  currentUser={currentUserObj}
                  onSwitchTab={setActiveTab}
                  projects={projects}
                  onClearAllProjectsHistory={() => {
                    projects.forEach(p => {
                      try {
                        localStorage.removeItem(`era_hist_backup_${p.id}`);
                      } catch {}
                    });
                    const updated = projects.map(p => ({
                      ...p,
                      progressPlanHistory: []
                    }));
                    setProjects(updated);
                    safeSetItem('era_proj_v28', JSON.stringify(updated));
                    updated.forEach(p => {
                      safeSyncProject(p).catch(() => {});
                    });
                    if (currentProject) {
                      setCurrentProject({
                        ...currentProject,
                        progressPlanHistory: []
                      });
                    }
                  }}
                />
              )}

              {activeTab === 'linear' && (
                <LinearDiagramView
                  project={currentProject}
                  onUpdateLinear={(linear) => handleProjectUpdate({ linear }, 'Linear Diagrams chains altered')}
                  onUpdateLinearSpur={(linearSpur) => handleProjectUpdate({ linearSpur }, 'Spur Road Linear Diagrams chains altered')}
                  onUpdateLinearPlan={(linearPlan) => handleProjectUpdate({ linearPlan }, 'Main Road Linear Progress Plan updated')}
                  onUpdateLinearPlanSpur={(linearPlanSpur) => handleProjectUpdate({ linearPlanSpur }, 'Spur Road Linear Progress Plan updated')}
                  onUpdateSpurLength={(spurRoadLengthKm) => handleProjectUpdate({ spurRoadLengthKm }, 'Spur Road target length altered')}
                  onUpdateMainLength={(mainRoadLengthKm) => {
                    const totalKm = currentProject.lengthKm || 65;
                    const newSpurKm = Math.max(0, Number((totalKm - mainRoadLengthKm).toFixed(2)));
                    handleProjectUpdate({ spurRoadLengthKm: newSpurKm }, 'Main Road target length altered');
                  }}
                  onUpdateProjectLength={(lengthKm) => handleProjectUpdate({ lengthKm }, 'Total Contract length altered')}
                  onToggleCappingLayer={(hasCappingLayer) => handleProjectUpdate({ hasCappingLayer }, 'Capping Layer configuration altered')}
                  onToggleDbmLayer={(hasDbmLayer) => handleProjectUpdate({ hasDbmLayer }, 'DBM (Dense Bituminous Macadam) Layer configuration altered')}
                  onToggleSpurRoad={(hasSpurRoad) => handleProjectUpdate({ hasSpurRoad }, 'Spur Road Option Toggled')}
                  onUpdateProject={handleProjectUpdate}
                />
              )}

              {activeTab === 'rowEditor' && (
                <RowStatusView
                  project={currentProject}
                  onUpdateRowMetrics={(rowMetrics) => handleProjectUpdate({ rowMetrics }, 'ROW checkmark list updated')}
                  onUpdateRowCompensation={(rowCompensation) => handleProjectUpdate({ rowCompensation }, 'ROW compensation payments updated')}
                  onUpdateUtilityCompensation={(utilityCompensation) => handleProjectUpdate({ utilityCompensation }, 'Utilities relocation compensation updated')}
                  onUpdateRowStatus={(rowStatus) => handleProjectUpdate({ rowStatus, rowMetrics: syncRowMetricsFromSections(currentProject.rowMetrics || [], rowStatus, currentProject.hasSpurRoad !== false) }, 'ROW status section table updated')}
                  onToggleSpurRoad={(hasSpurRoad) => handleProjectUpdate({ hasSpurRoad, rowMetrics: syncRowMetricsFromSections(currentProject.rowMetrics || [], currentProject.rowStatus || [], hasSpurRoad) }, 'Spur Road Option Toggled')}
                />
              )}


              {activeTab === 'qtyEditor' && (
                <QuantityEditorView
                  project={currentProject}
                  onUpdateQuantities={(quantities) => handleProjectUpdate({ quantities }, 'Quantity volumes modified')}
                  onUpdateProject={handleProjectUpdate}
                />
              )}

              {activeTab === 'workProgram' && (
                <WorkProgramView
                  project={currentProject}
                  currentUser={currentUserObj}
                  onUpdateActivities={(workProgram) => handleProjectUpdate({ workProgram }, 'Work program schedule modified')}
                />
              )}

              {activeTab === 'bonds' && (
                <BondsGuaranteeView
                  project={currentProject}
                  currentUser={currentUserObj || undefined}
                  onUpdateBonds={(bonds) => handleProjectUpdate({ bonds }, 'Bonds escrow amended')}
                />
              )}

              {activeTab === 'resourceMobilization' && (
                <ResourceMobilizationView
                  project={currentProject}
                  allProjects={projects}
                  currentUser={currentUserObj}
                  onUpdateProject={handleProjectUpdate}
                  isReadonly={!canUserEditPage(currentUserObj, 'resourceMobilization')}
                />
              )}

              {activeTab === 'risks' && (
                <ProjectRisksView
                  project={currentProject}
                  onUpdateRisks={(risks) => handleProjectUpdate({ risks }, 'Project risks register updated')}
                  isReadonly={!canUserEditPage(currentUserObj, 'risks')}
                  onProjectUpdate={handleProjectUpdate}
                  currentUser={currentUserObj}
                  standardRiskWeights={standardRiskWeights}
                  onUpdateStandardRiskWeights={handleUpdateStandardRiskWeights}
                />
              )}

              {activeTab === 'consultant' && (
                <SupervisionConsultantView
                  project={currentProject}
                  projects={projects}
                  onUpdateProject={handleProjectUpdate}
                  isReadonly={!canUserEditPage(currentUserObj, 'consultant')}
                  currentUser={currentUserObj}
                />
              )}

              {activeTab === 'submittalLog' && (
                <SubmittalLogView
                  project={currentProject}
                  onProjectUpdate={handleProjectUpdate}
                  isReadonly={!canUserEditPage(currentUserObj, 'submittalLog')}
                  currentUserObj={currentUserObj}
                />
              )}

              {activeTab === 'issueLog' && (
                <IssueLogView
                  project={currentProject}
                  onProjectUpdate={handleProjectUpdate}
                  isAdmin={canUserEditPage(currentUserObj, 'issueLog')}
                  currentUserObj={currentUserObj}
                />
              )}

              {activeTab === 'dailyActivities' && (
                <DailyActivitiesView
                  project={currentProject}
                  allProjects={projects}
                  onUpdateProject={(updProj, actionDesc) => {
                    handleProjectUpdate(updProj, actionDesc);
                  }}
                  isReadonly={!canUserEditPage(currentUserObj, 'dailyActivities')}
                  currentUserObj={currentUserObj}
                />
              )}

              {activeTab === 'evm' && (
                <EvmView
                  project={currentProject}
                  onUpdateProject={(updProj, actionDesc) => handleProjectUpdate(updProj, actionDesc || 'Updated EVM configuration')}
                  isReadonly={!canUserEditPage(currentUserObj, 'evm')}
                  tcpiAlertThreshold={tcpiAlertThreshold}
                />
              )}

              {activeTab === 'analysis' && (
                <ComprehensiveAnalysisView 
                  project={currentProject} 
                  onUpdateProject={(updProj, actionDesc) => handleProjectUpdate(updProj, actionDesc || 'Updated Comprehensive Analysis')}
                  isReadonly={!canUserEditPage(currentUserObj, 'analysis')}
                />
              )}

              {activeTab === 'documentation' && (
                <DocumentationView 
                  project={currentProject}
                  onUpdateDocuments={(docs) => handleProjectUpdate({ documents: docs }, 'Project documents list updated')}
                  isReadonly={!canUserEditPage(currentUserObj, 'documentation')}
                />
              )}

              {activeTab === 'workspace' && (
                <WorkspaceView 
                  projects={projects}
                  onRestoreProjects={(restored) => {
                    setProjects(restored);
                    safeSetItem('era_proj_v28', JSON.stringify(restored));
                    // Sync every project back to server database to keep them in sync
                    restored.forEach(p => {
                      safeSyncProject(p).catch(err => console.warn('Restore sync failed:', err));
                    });
                    // Select first project or current project if it still exists
                    if (restored.length > 0) {
                      const stillExists = restored.find(p => p.id === currentProject.id);
                      setCurrentProject(stillExists || restored[0]);
                    }
                  }}
                />
              )}

              {activeTab === 'approvalWorkflow' && (
                <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-700/60 shadow-sm">
                  <ApprovalWorkflowManager
                    currentUser={currentUserObj}
                    projects={projects}
                    drafts={privateDrafts}
                    approvals={pendingApprovals}
                    auditLogs={workflowAuditLogs}
                    users={usersListState}
                    currentProjectId={currentProject.id}
                    onSaveDrafts={(updatedDrafts) => {
                      setPrivateDrafts(updatedDrafts);
                      safeSetItem('era_private_drafts_v1', JSON.stringify(updatedDrafts));
                    }}
                    onSaveApprovals={(updatedApprovals) => {
                      setPendingApprovals(updatedApprovals);
                      safeSetItem('era_appr_v28', JSON.stringify(updatedApprovals));
                      safeSyncApprovals(updatedApprovals).catch(err => {
                        console.warn('Approvals cloud sync failed:', err);
                      });
                    }}
                    onSaveProjects={(updatedProjects) => {
                      setProjects(updatedProjects);
                      safeSetItem('era_proj_v28', JSON.stringify(updatedProjects));
                      if (currentProjectId) {
                        const curr = updatedProjects.find(p => p.id === currentProjectId);
                        if (curr) setCurrentProject(curr);
                      }
                      updatedProjects.forEach(p => {
                        safeSyncProject(p).catch(err => console.warn('Project sync failed:', err));
                      });
                    }}
                    onLogAuditAction={(newLog) => {
                      const fullEntry: WorkflowAuditLogEntry = {
                        ...newLog,
                        id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                        timestamp: new Date().toISOString()
                      };
                      setWorkflowAuditLogs(prev => {
                        const updated = [fullEntry, ...prev].slice(0, 500);
                        safeSetItem('era_workflow_audit_logs_v1', JSON.stringify(updated));
                        return updated;
                      });
                    }}
                    onNavigateToEdit={(projectId, sectionId) => {
                      if (projectId && projectId !== currentProjectId) {
                        handleSelectProject(projectId);
                      }
                      if (sectionId) {
                        setActiveTab(sectionId);
                      }
                    }}
                  />
                </div>
              )}

              {activeTab === 'history' && (
                <HistoryView
                  project={currentProject}
                  onTakeSnapshot={handleTakeSnapshot}
                  onClearHistory={handleClearHistory}
                  onProjectUpdate={handleProjectUpdate}
                  currentUserObj={currentUserObj}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  darkMode={darkMode}
                  onToggleDarkMode={handleToggleDarkMode}
                  vantaColor={vantaColor}
                  vantaBgColor={vantaBgColor}
                  vantaPoints={vantaPoints}
                  onUpdateVanta={handleUpdateVantaSettings}
                  onResetVanta={handleResetVanta}
                  customBgColor={customBgColor}
                  customTxtColor={customTxtColor}
                  customWordColor={customWordColor}
                  customTxtBgColor={customTxtBgColor}
                  customChartTooltipBgColor={customChartTooltipBgColor}
                  onUpdateCustomColors={handleUpdateCustomColors}
                  onResetCustomColors={handleResetCustomColors}
                  currentUser={currentUserObj}
                  onOpenThemeCustomizer={() => setIsThemeCustomizerOpen(true)}
                  contractorWeights={contractorWeights}
                  consultantWeights={consultantWeights}
                  onUpdateScoringWeights={(cont, cons) => {
                    setContractorWeights(cont);
                    setConsultantWeights(cons);
                  }}
                  allUsers={usersListState}
                  onApproveUser={handleApproveUserSetting}
                  onRejectUser={handleRejectUserSetting}
                  pdfReportConfig={pdfReportConfig}
                  onUpdatePdfReportConfig={setPdfReportConfig}
                  auditLogs={workflowAuditLogs}
                  projects={projects}
                  currentProject={currentProject}
                  onClearAuditLogs={() => {
                    setWorkflowAuditLogs(prev => {
                      const remaining = currentProject?.id
                        ? prev.filter(l => l.projectId !== currentProject.id)
                        : [];
                      safeSetItem('era_workflow_audit_logs_v1', JSON.stringify(remaining));
                      return remaining;
                    });
                  }}
                  themeSettings={themeSettings}
                  onUpdateThemeSettings={(updated) => {
                    setThemeSettings(updated);
                    safeSetSmallItem('era_theme_settings', JSON.stringify(updated));
                  }}
                  tcpiAlertThreshold={tcpiAlertThreshold}
                  onUpdateTcpiAlertThreshold={(threshold) => {
                    setTcpiAlertThreshold(threshold);
                    safeSetSmallItem('era_tcpi_alert_threshold', String(threshold));
                  }}
                />
              )}
            </>
          )}
        </div>
            </div>

            {/* Real-time AI Contract Assistant Chat Widget */}
            <AiAssistantChat
              project={currentProject}
              currentUserObj={currentUserObj}
              onProjectUpdate={handleProjectUpdate}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Profile Settings Modal Overlay */}
      <AnimatePresence>
        {showDraftsPlayground && (
          <DraftPlayground
            currentUser={currentUserObj}
            onClose={() => setShowDraftsPlayground(false)}
          />
        )}
      </AnimatePresence>

      {/* Delete Project Confirmation Dialog */}
      <DeleteProjectModal
        project={projectToDeletePending}
        isOpen={Boolean(projectToDeletePending)}
        onClose={() => setProjectToDeletePending(null)}
        onConfirmDelete={handleConfirmExecuteDeleteProject}
      />

      {/* User Profile & Security Settings Modal */}
      {showProfile && currentUserObj && (
        <UserProfileModal
          currentUser={currentUserObj}
          allUsers={usersListState}
          isOpen={showProfile}
          onClose={() => setShowProfile(false)}
          onUpdateCredentials={handleSelfUpdateCredentials}
          onRemoveOtherDeviceRecords={handleRemoveOtherDeviceRecords}
          onRemoveSpecificDeviceRecord={handleRemoveSpecificDeviceRecord}
        />
      )}

      {/* Admin User Management Modal Overlay */}
      {showAdmin && (
        currentUserObj?.role === 'admin' || 
        currentUserObj?.role === 'master_admin' || 
        currentUserObj?.role === 'ict_user_admin' ||
        currentUserObj?.role === 'directorate_admin' || 
        currentUserObj?.role === 'pmo_admin' || 
        currentUserObj?.username === 'proj_1781786415663'
      ) && currentUserObj?.role !== 'cpm_admin' && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-4xl bg-white dark:bg-slate-800 rounded-3xl border border-slate-150 dark:border-slate-700/60 shadow-xl flex flex-col max-h-[90vh] overflow-hidden"
          >
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-750 p-5 pb-3.5 shrink-0">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm text-slate-800 dark:text-zinc-100 uppercase tracking-wider">
                    User Access Administration
                  </h3>
                  {Object.keys(editedUsers).some(un => hasUserChanges(un)) && (
                    <span className="bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900 text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full animate-pulse">
                      Unsaved Changes
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-lg border bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60">
                  {currentUserObj?.role === 'directorate_admin'
                    ? `🏢 Directorate Admin: ${currentUserObj.assignedDirectorate || 'Assigned Directorate'}`
                    : currentUserObj?.role === 'pmo_admin'
                    ? `📁 PMO Admin: ${currentUserObj.assignedPmo || 'Assigned PMO'} (${currentUserObj.assignedDirectorate || 'Directorate'})`
                    : currentUserObj?.role === 'ict_user_admin'
                    ? '🛡️ ICT User Admin (Unlock, Users & Project Access)'
                    : '🛡️ Master System Administration'}
                </span>
              </div>
              <button 
                onClick={() => {
                  setShowAdmin(false);
                  const updatedProjects = [...projects];
                  setProjects(updatedProjects);
                }}
                className="text-xs font-bold text-slate-400 hover:text-slate-650 cursor-pointer"
              >
                Close
              </button>
            </div>

            {/* Scrollable Modal Content */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4">

            {/* Quick Create user form */}
            <form onSubmit={(e) => {
              e.preventDefault();
              const frm = e.target as any;
              const un = frm.un.value.trim();
              const pw = frm.pw.value;
              const rl = newUserRole;
              if (!un || !pw) return;

              const ua = getUsers();
              if (ua.some(u => u.username.toLowerCase() === un.toLowerCase())) {
                alert('User already exists!');
                return;
              }

              const pwError = validatePassword(pw, rl);
              if (pwError) {
                alert(pwError);
                return;
              }

              const isDirAdmin = currentUserObj?.role === 'directorate_admin';
              const isPmoAdmin = currentUserObj?.role === 'pmo_admin';

              const fnVal = frm.fn?.value?.trim() || undefined;
              const emailVal = frm.email?.value?.trim() || undefined;
              const phoneVal = frm.phone?.value?.trim() || undefined;

              const newUser: User = { 
                username: un, 
                fullName: fnVal,
                email: emailVal,
                phone: phoneVal,
                password: pw, 
                role: rl, 
                status: (frm.st?.value as 'Active' | 'Inactive') || 'Active', 
                accessibleProjects: [],
                assignedBy: currentUserObj?.username,
                registeredAt: new Date().toISOString(),
                approvedBy: currentUserObj?.username,
                approvedAt: new Date().toISOString(),
                isPendingApproval: false
              };
              
              if (isPmoAdmin) {
                newUser.assignedDirectorate = currentUserObj?.assignedDirectorate || 'Southern';
                newUser.assignedPmo = currentUserObj?.assignedPmo || 'PMO 1';
              } else if (isDirAdmin) {
                newUser.assignedDirectorate = currentUserObj?.assignedDirectorate || 'Southern';
                if (frm.pmo?.value) newUser.assignedPmo = frm.pmo.value;
              } else {
                if (rl === 'directorate_admin') {
                   newUser.assignedDirectorate = frm.dir?.value;
                } else if (rl === 'pmo_admin') {
                   newUser.assignedPmo = frm.pmo?.value;
                   if (frm.dir?.value) newUser.assignedDirectorate = frm.dir.value;
                } else {
                   if (frm.dir?.value) newUser.assignedDirectorate = frm.dir.value;
                   if (frm.pmo?.value) newUser.assignedPmo = frm.pmo.value;
                }
              }

              saveUsers([...ua, newUser]);
              frm.reset();
              setNewUserRole('viewer');
              alert(`User ${un} created successfully.`);
            }} className="bg-slate-50 dark:bg-slate-900/40 border p-3 rounded-2xl space-y-3">
              <h4 className="text-2xs font-extrabold text-slate-400 uppercase tracking-wider block">Add New User to Network</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input name="fn" type="text" placeholder="Full Name (e.g. John Doe)" className="bg-white dark:bg-slate-800 text-xs px-2.5 py-1 border rounded-lg" />
                <input name="email" type="email" placeholder="Email Address" className="bg-white dark:bg-slate-800 text-xs px-2.5 py-1 border rounded-lg" />
                <input name="phone" type="text" placeholder="Phone Number" className="bg-white dark:bg-slate-800 text-xs px-2.5 py-1 border rounded-lg" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input required name="un" type="text" placeholder="Username *" className="bg-white dark:bg-slate-800 text-xs px-2.5 py-1 border rounded-lg" />
                <div className="flex flex-col gap-1">
                  <div className="relative">
                    <input required name="pw" type={newPasswordVisible ? "text" : "password"} placeholder="Passcode" className="bg-white dark:bg-slate-800 text-xs pl-2.5 pr-7 py-1 border rounded-lg w-full" />
                    <button
                      type="button"
                      onClick={() => setNewPasswordVisible(!newPasswordVisible)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-650 cursor-pointer p-0.5"
                      title={newPasswordVisible ? "Hide password" : "Show password"}
                    >
                      {newPasswordVisible ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
                <select name="rl" value={newUserRole} onChange={(e) => setNewUserRole(e.target.value as User['role'])} className="bg-white dark:bg-slate-800 text-[10px] py-1 border rounded-lg font-bold">
                  <option value="era_approver">🏛️ ERA Approver</option>
                  <option value="era_editor">✏️ ERA Editor</option>
                  <option value="consultant_approver">👔 Consultant Approver</option>
                  <option value="consultant_editor">📝 Consultant Editor</option>
                  <option value="contractor_editor">🚜 Contractor Editor (Submittal Log Only)</option>
                  <option value="editor">Standard Editor</option>
                  <option value="viewer">Viewer only</option>
                  <option value="approver">Standard Approver</option>
                  {(currentUserObj?.role === 'master_admin' || currentUserObj?.role === 'admin' || currentUserObj?.role === 'ict_user_admin' || currentUserObj?.username === 'proj_1781786415663') && (
                    <>
                      <option value="admin">Admin</option>
                      <option value="master_admin">Master Admin</option>
                      <option value="ict_user_admin">ICT User Admin (Unlock & User Access Only)</option>
                      <option value="cpm_admin">CPM Admin (All Projects)</option>
                      <option value="directorate_admin">Directorate Admin</option>
                    </>
                  )}
                  {(currentUserObj?.role === 'master_admin' || currentUserObj?.role === 'admin' || currentUserObj?.role === 'ict_user_admin' || currentUserObj?.role === 'directorate_admin' || currentUserObj?.username === 'proj_1781786415663') && (
                    <option value="pmo_admin">PMO Admin</option>
                  )}
                </select>
                <select name="st" className="bg-white dark:bg-slate-800 text-[10px] py-1 border rounded-lg font-bold">
                  <option value="Active">🟢 Active</option>
                  <option value="Inactive">🔴 Inactive</option>
                </select>
              </div>

              {newUserRole !== 'master_admin' && newUserRole !== 'ict_user_admin' && newUserRole !== 'admin' && newUserRole !== 'cpm_admin' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wide">
                      Assign Directorate {newUserRole !== 'directorate_admin' ? '(Optional)' : ''}
                    </label>
                    {currentUserObj?.role === 'directorate_admin' || currentUserObj?.role === 'pmo_admin' ? (
                      <input 
                        type="text" 
                        disabled 
                        value={currentUserObj?.assignedDirectorate || 'Southern'} 
                        className="bg-slate-100 dark:bg-slate-800/60 text-xs py-1 px-2 border rounded-lg font-semibold text-slate-600 dark:text-slate-400 cursor-not-allowed"
                      />
                    ) : (
                      <select name="dir" className="bg-white dark:bg-slate-800 text-xs py-1 px-2 border rounded-lg font-semibold">
                        {newUserRole !== 'directorate_admin' && <option value="">-- None / All --</option>}
                        {programDirectorates.map((d, dIdx) => <option key={`newusr-dir-${d}-${dIdx}`} value={d}>{d}</option>)}
                      </select>
                    )}
                  </div>
                  {newUserRole !== 'directorate_admin' && (
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-slate-400 font-bold uppercase tracking-wide">
                        Assign PMO {newUserRole !== 'pmo_admin' ? '(Optional)' : ''}
                      </label>
                      {currentUserObj?.role === 'pmo_admin' ? (
                        <input 
                          type="text" 
                          disabled 
                          value={currentUserObj?.assignedPmo || 'PMO 1'} 
                          className="bg-slate-100 dark:bg-slate-800/60 text-xs py-1 px-2 border rounded-lg font-semibold text-slate-600 dark:text-slate-400 cursor-not-allowed"
                        />
                      ) : (
                        <select name="pmo" className="bg-white dark:bg-slate-800 text-xs py-1 px-2 border rounded-lg font-semibold">
                          {newUserRole !== 'pmo_admin' && <option value="">-- None / All --</option>}
                          {pmos.map((p, pIdx) => <option key={`newusr-pmo-${p}-${pIdx}`} value={p}>{p}</option>)}
                        </select>
                      )}
                    </div>
                  )}
                </div>
              )}
              <p className="text-[10px] text-slate-450 dark:text-slate-400">
                ⚠️ <span className="font-bold">Password requirements:</span> Minimum 8 characters, 1 number, and 1 uppercase letter. (Role of Admin is exempt from this requirement).
              </p>
              <button type="submit" className="w-full bg-blue-600 text-white rounded-xl py-1 text-2xs font-bold uppercase">
                Save New User Profile
              </button>
            </form>

            {/* Users grid list */}
            <div className="space-y-3.5">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                <h4 className="text-2xs font-extrabold text-slate-400 uppercase tracking-wider block">List of Registered Users</h4>
                {Object.keys(editedUsers).some(un => hasUserChanges(un)) && (
                  <span className="text-[10px] text-amber-500 font-extrabold bg-amber-50 dark:bg-amber-950/20 px-2 py-0.5 rounded-lg border border-amber-100 dark:border-amber-900/40 self-start sm:self-auto animate-pulse">
                    ⚠️ {Object.keys(editedUsers).filter(un => hasUserChanges(un)).length} User(s) have unsaved access edits
                  </span>
                )}
              </div>

              {/* Global Save All Banner */}
              {Object.keys(editedUsers).some(un => hasUserChanges(un)) && (
                <div className="bg-indigo-600 dark:bg-indigo-700 text-white p-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg border border-indigo-500 dark:border-indigo-600 animate-fade-in">
                  <div className="text-xs">
                    <p className="font-extrabold flex items-center gap-1.5 text-zinc-100">
                      <span>⚙️</span> UNSAVED USER ACCESS CHANGES DETECTED
                    </p>
                    <p className="text-[10px] text-indigo-100 mt-0.5">
                      You modified privileges, account statuses, or project visibility. Save to commit updates to the database.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <button
                      type="button"
                      onClick={discardAllUserDrafts}
                      className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-indigo-100 hover:text-white rounded-xl text-2xs font-extrabold uppercase transition cursor-pointer"
                    >
                      Discard All
                    </button>
                    <button
                      type="button"
                      onClick={saveAllUserDrafts}
                      className="px-4 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-2xs font-extrabold uppercase transition shadow-sm flex items-center gap-1 cursor-pointer"
                    >
                      💾 Save All Changes
                    </button>
                  </div>
                </div>
              )}

              {(() => {
                const isMasterAdmin = currentUserObj?.role === 'admin' || currentUserObj?.role === 'master_admin' || currentUserObj?.role === 'ict_user_admin' || currentUserObj?.username === 'proj_1781786415663';
                const isDirAdmin = currentUserObj?.role === 'directorate_admin';
                const isPmoAdmin = currentUserObj?.role === 'pmo_admin';

                const filteredUsers = getUsers().filter(u => {
                  const unLower = (u.username || '').trim().toLowerCase();
                  // Permanently hide master admin 'ersidoabay' from the user access administration panel
                  if (unLower === 'ersidoabay' || unLower === 'ersido' || unLower === 'ersido abayneh' || unLower.includes('ersidoabay')) {
                    return false;
                  }

                  if (isMasterAdmin) return true;
                  
                  // Directorate Admin can manage users assigned to their Directorate, created by them, or unassigned pending approvals
                  if (isDirAdmin) {
                    if (u.role === 'master_admin' || u.role === 'admin' || u.role === 'cpm_admin') {
                      return u.username === currentUserObj?.username;
                    }
                    if (u.assignedDirectorate === currentUserObj?.assignedDirectorate) return true;
                    if (u.assignedBy === currentUserObj?.username) return true;
                    if (u.username === currentUserObj?.username) return true;
                    if (u.isPendingApproval && (!u.assignedDirectorate || u.assignedDirectorate === currentUserObj?.assignedDirectorate)) return true;
                    return false;
                  }

                  // PMO Admin can manage users assigned to their PMO, created by them, or with project access in that PMO
                  if (isPmoAdmin) {
                    if (u.role === 'master_admin' || u.role === 'admin' || u.role === 'directorate_admin' || u.role === 'cpm_admin') {
                      return u.username === currentUserObj?.username;
                    }
                    if (u.assignedPmo === currentUserObj?.assignedPmo) return true;
                    if (u.assignedBy === currentUserObj?.username) return true;
                    if (u.username === currentUserObj?.username) return true;
                    if (u.isPendingApproval && (!u.assignedPmo || u.assignedPmo === currentUserObj?.assignedPmo)) return true;
                    return false;
                  }

                  return u.assignedBy === currentUserObj?.username || u.username === currentUserObj?.username;
                });

                let adminUsersList = deduplicateUsers(filteredUsers);
                if (userSearchQuery.trim()) {
                  const q = userSearchQuery.toLowerCase();
                  adminUsersList = adminUsersList.filter(u => 
                    u.username.toLowerCase().includes(q) || 
                    (u.fullName && u.fullName.toLowerCase().includes(q))
                  );
                }
                const currentSelectedUser = adminUsersList.find(u => u.username === selectedAdminUser) || adminUsersList[0] || null;

                const displayedUsersList = adminUsersList.slice(0, 100);

                return (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5 border border-slate-150 dark:border-slate-800 p-4 rounded-2xl bg-slate-50/30 dark:bg-slate-900/10 min-h-[420px]">
                    {/* Left Column: User Buttons list */}
                    <div className="md:col-span-1 space-y-1.5 max-h-[400px] overflow-y-auto pr-2 border-r border-slate-150 dark:border-slate-800/80">
                      
                      <div className="mb-3 sticky top-0 bg-slate-50/90 dark:bg-slate-900/90 backdrop-blur-sm pt-1 pb-2 z-10">
                        <input
                          type="text"
                          placeholder="Search users..."
                          value={userSearchQuery}
                          onChange={(e) => setUserSearchQuery(e.target.value)}
                          className="w-full bg-white dark:bg-slate-800 text-xs px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-zinc-200 focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <span className="text-[10px] text-slate-450 dark:text-slate-400 block font-extrabold mb-2 uppercase tracking-wider">
                        Click User Name to Select:
                      </span>
                      {displayedUsersList.length === 0 ? (
                        <p className="text-3xs text-slate-400 text-center py-6 font-bold">No users found.</p>
                      ) : (
                        displayedUsersList.map((u, idx) => {
                          const isSelected = currentSelectedUser?.username === u.username;
                          const uDraft = editedUsers[u.username] || u;
                          const hasChanges = hasUserChanges(u.username);
                          const isPending = uDraft.isPendingApproval || u.isPendingApproval;

                          return (
                            <button
                              key={`usr-${u.username}-${idx}`}
                              type="button"
                              onClick={() => {
                                setSelectedAdminUser(u.username);
                              }}
                              className={`w-full text-left p-3 rounded-xl border transition-all duration-150 cursor-pointer flex flex-col gap-1.5 ${
                                isSelected
                                  ? 'bg-blue-600/10 dark:bg-blue-400/10 border-blue-500 text-blue-700 dark:text-blue-300 ring-1 ring-blue-500/20 font-bold scale-[1.01]'
                                  : 'bg-white hover:bg-slate-100 dark:bg-slate-850 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-750 text-slate-700 dark:text-zinc-300 hover:border-slate-350'
                              }`}
                            >
                              <div className="flex items-center justify-between w-full">
                                <span className="truncate font-black text-xs tracking-tight">
                                  👤 {u.username}
                                </span>
                                {hasChanges && (
                                  <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse shrink-0" title="Unsaved changes" />
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 flex-wrap text-[9px]">
                                <span className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-bold capitalize text-[8px] text-slate-600 dark:text-slate-400 border border-slate-200/40 dark:border-slate-700/40">
                                  {uDraft.role}
                                </span>

                                {isPending && (
                                  <span className="bg-amber-500 text-white rounded px-1.5 py-0.5 font-extrabold text-[8px] animate-pulse">
                                    Pending
                                  </span>
                                )}

                                {(uDraft.status || 'Active') === 'Inactive' && (
                                  <span className="bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-450 px-1.5 py-0.5 rounded font-extrabold text-[8px] border border-rose-200/20">
                                    Inactive
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {/* Right Column: Dynamic Master-Detail Config Panel */}
                    <div className="md:col-span-2 space-y-4">
                      {currentSelectedUser ? (() => {
                        const u = currentSelectedUser;
                        const uDraft = editedUsers[u.username] || u;
                        const hasChanges = hasUserChanges(u.username);
                        const isPending = uDraft.isPendingApproval || u.isPendingApproval;

                        return (
                          <div className="space-y-4 animate-fade-in">
                            {/* Selected User Header Card */}
                            <div className="bg-white dark:bg-slate-850 border border-slate-150 dark:border-slate-750 p-3.5 rounded-2xl space-y-2">
                              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                                <div>
                                  <h4 className="text-sm font-black text-slate-800 dark:text-zinc-100 flex items-center gap-2 flex-wrap">
                                    <span>👤</span> {uDraft.fullName || u.fullName || u.username}
                                    <span className="text-xs text-slate-400 font-mono">(@{u.username})</span>
                                    {uDraft.username !== u.username && (
                                      <span className="text-xs text-amber-600 dark:text-amber-400 font-extrabold flex items-center gap-1">
                                        ➔ {uDraft.username} <span className="text-[8px] font-normal italic">(unsaved name change)</span>
                                      </span>
                                    )}
                                  </h4>
                                  <p className="text-[10px] text-slate-450 dark:text-slate-400 mt-0.5 leading-snug">
                                    Configure identity credentials, privileges, approval authority, and contract scopes.
                                  </p>
                                </div>

                                {u.username !== currentUserObj?.username && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (confirm(`Are you sure you want to permanently delete user "${u.username}"?`)) {
                                        const updated = getUsers().filter(x => x.username !== u.username);
                                        saveUsers(updated);
                                        discardUserDraft(u.username);
                                        setSelectedAdminUser(null);
                                        setShowAdmin(false);
                                        setTimeout(() => setShowAdmin(true), 30);
                                      }
                                    }}
                                    className="text-[10px] font-bold text-rose-500 hover:text-rose-600 hover:underline cursor-pointer flex items-center gap-1 border border-rose-200 dark:border-rose-950/60 px-2 py-1 rounded-lg bg-rose-500/5 hover:bg-rose-500/10 transition"
                                  >
                                    🗑️ Delete Profile
                                  </button>
                                )}
                              </div>

                              {/* Quick Credential Badges Row */}
                              <div className="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[10px]">
                                <span className="px-2 py-0.5 rounded-md font-extrabold text-[9px] uppercase border bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60">
                                  Role: {uDraft.role}
                                </span>
                                <span className={`px-2 py-0.5 rounded-md font-extrabold text-[9px] uppercase border ${
                                  (uDraft.status || 'Active') === 'Active'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                                    : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300'
                                }`}>
                                  Status: {uDraft.status || 'Active'}
                                </span>
                                {isPending ? (
                                  <span className="px-2 py-0.5 bg-amber-500 text-white rounded-md font-extrabold text-[9px] uppercase animate-pulse">
                                    ⏳ Pending Approval
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 bg-emerald-600 text-white rounded-md font-extrabold text-[9px] uppercase">
                                    ✓ Approved & Active
                                  </span>
                                )}
                                {(uDraft.hasApprovalCredential || u.hasApprovalCredential) && (
                                  <span className="px-2 py-0.5 bg-purple-600 text-white rounded-md font-extrabold text-[9px] uppercase flex items-center gap-1">
                                    🛡️ Approval Authority
                                  </span>
                                )}
                                {uDraft.email && (
                                  <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-md text-[9px]">
                                    ✉️ {uDraft.email}
                                  </span>
                                )}
                                {uDraft.phone && (
                                  <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-md text-[9px]">
                                    📞 {uDraft.phone}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Control Area Selector Tabs */}
                            <div className="flex border-b border-slate-150 dark:border-slate-800 gap-1 p-0.5 bg-slate-100 dark:bg-slate-900/60 rounded-xl overflow-x-auto">
                              <button
                                type="button"
                                onClick={() => setSelectedAdminTab('projects')}
                                className={`flex-1 py-1.5 px-2 text-center rounded-lg text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                                  selectedAdminTab === 'projects'
                                    ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs border border-slate-200 dark:border-slate-700 font-black'
                                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-450 dark:hover:text-zinc-200 font-extrabold'
                                }`}
                              >
                                📁 Select Projects
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedAdminTab('pages')}
                                className={`flex-1 py-1.5 px-2 text-center rounded-lg text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                                  selectedAdminTab === 'pages'
                                    ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs border border-slate-200 dark:border-slate-700 font-black'
                                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-450 dark:hover:text-zinc-200 font-extrabold'
                                }`}
                              >
                                📑 Page Editing Scope
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedAdminTab('credentials')}
                                className={`flex-1 py-1.5 px-2 text-center rounded-lg text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                                  selectedAdminTab === 'credentials'
                                    ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs border border-slate-200 dark:border-slate-700 font-black'
                                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-450 dark:hover:text-zinc-200 font-extrabold'
                                }`}
                              >
                                🔑 Credentials & Status
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedAdminTab('activities')}
                                className={`flex-1 py-1.5 px-2 text-center rounded-lg text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                                  selectedAdminTab === 'activities'
                                    ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs border border-slate-200 dark:border-slate-700 font-black'
                                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-450 dark:hover:text-zinc-200 font-extrabold'
                                }`}
                              >
                                ⚡ Security & Activities
                              </button>
                            </div>

                            {/* TAB 1: SELECT ACCESSIBLE PROJECTS */}
                            {selectedAdminTab === 'projects' && (
                              <div className="space-y-3 animate-fade-in">
                                <div className="bg-white dark:bg-slate-850 border border-slate-150 dark:border-slate-750 p-3.5 rounded-2xl space-y-2.5">
                                  <span className="text-[10px] text-slate-450 dark:text-slate-400 block font-bold uppercase tracking-wider">
                                    Project Scopes Assignment
                                  </span>
                                  <p className="text-3xs text-slate-500 dark:text-slate-400 leading-snug font-medium">
                                    Toggle checkboxes below to manually whitelist specific contract accessibility. Users with Directorates or PMOs mapped to their accounts will match relevant projects automatically.
                                  </p>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-2xs max-h-52 overflow-y-auto pr-1">
                                    {projects.filter(proj => {
                                      // Restrict visible projects to admin's scope
                                      if (isDirAdmin) {
                                        return (proj.programDirectorate || 'Southern') === currentUserObj?.assignedDirectorate;
                                      }
                                      if (isPmoAdmin) {
                                        return (proj.pmo || '') === currentUserObj?.assignedPmo;
                                      }
                                      if (uDraft.role === 'admin' || uDraft.role === 'master_admin' || uDraft.role === 'ict_user_admin') return true;
                                      if (uDraft.assignedDirectorate && uDraft.assignedPmo) {
                                         return (proj.programDirectorate || 'Southern') === uDraft.assignedDirectorate && (proj.pmo || '') === uDraft.assignedPmo;
                                      } else if (uDraft.assignedDirectorate) {
                                         return (proj.programDirectorate || 'Southern') === uDraft.assignedDirectorate;
                                      } else if (uDraft.assignedPmo) {
                                         return (proj.pmo || '') === uDraft.assignedPmo;
                                      }
                                      return true;
                                    }).map((proj) => {
                                      const isMaster = uDraft.role === 'admin' || uDraft.role === 'master_admin' || uDraft.role === 'ict_user_admin';
                                      const isDirAdminUser = uDraft.role === 'directorate_admin' && (proj.programDirectorate || 'Southern') === uDraft.assignedDirectorate;
                                      const isPmoAdminUser = uDraft.role === 'pmo_admin' && (proj.pmo || '') === uDraft.assignedPmo;

                                      const hasAutoAccess = isMaster || isDirAdminUser || isPmoAdminUser;
                                      const accessible = hasAutoAccess || (uDraft.accessibleProjects || []).includes(proj.id);
                                      const originalAccessible = (u.accessibleProjects || []).includes(proj.id);
                                      const isChanged = !hasAutoAccess && (accessible !== originalAccessible);

                                      return (
                                        <label key={`uacc-proj-${proj.id}`} className={`flex items-center gap-2 p-2 rounded-xl cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition ${
                                          isChanged ? 'text-amber-700 dark:text-amber-400 font-extrabold bg-amber-500/5' : 'text-slate-650 dark:text-slate-350 bg-slate-50/40 dark:bg-slate-900/10'
                                        }`}>
                                          <input
                                            type="checkbox"
                                            checked={accessible}
                                            disabled={hasAutoAccess}
                                            onChange={() => {
                                              if (hasAutoAccess) return;
                                              let currentAcc = uDraft.accessibleProjects || [];
                                              if ((uDraft.accessibleProjects || []).includes(proj.id)) {
                                                currentAcc = currentAcc.filter(id => id !== proj.id);
                                              } else {
                                                currentAcc = [...currentAcc, proj.id];
                                              }
                                              updateUserDraft(u.username, 'accessibleProjects', currentAcc);
                                            }}
                                            className={`rounded border-slate-300 pointer-events-auto text-blue-600 focus:ring-blue-500 ${
                                              isChanged ? 'ring-1 ring-amber-400' : ''
                                            }`}
                                          />
                                          <span className="truncate flex-1">
                                            {proj.name}
                                            {isChanged && <span className="text-[8px] font-normal italic ml-1 text-amber-500">(changed)</span>}
                                            {hasAutoAccess && (
                                              <span className="text-[8px] bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400 px-1.5 py-0.2 rounded ml-1.5 font-extrabold tracking-wide uppercase shrink-0">
                                                Auto-access
                                              </span>
                                            )}
                                          </span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* TAB 2: ASSIGN SPECIFIC PAGE EDITING PERMISSIONS */}
                            {selectedAdminTab === 'pages' && (
                              <div className="space-y-3 animate-fade-in">
                                <div className="bg-white dark:bg-slate-850 border border-slate-150 dark:border-slate-750 p-3.5 rounded-2xl space-y-3">
                                  <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                                    <div>
                                      <span className="text-[11px] text-slate-800 dark:text-zinc-100 block font-black uppercase tracking-wider flex items-center gap-1.5">
                                        <span>📑</span> Assign Specific Page Editing Permissions
                                      </span>
                                      <p className="text-[10px] text-slate-450 dark:text-slate-400 mt-0.5 leading-snug">
                                        Select which specific system pages user <strong>{uDraft.username}</strong> is permitted to edit. Unchecked pages will remain in Read-Only mode for this user.
                                      </p>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const allPageIds = ALL_EDITABLE_PAGES.map(p => p.id);
                                          updateUserDraft(u.username, 'assignedPages', allPageIds);
                                        }}
                                        className="px-2 py-1 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900 text-blue-600 dark:text-blue-400 rounded-lg text-[9px] font-extrabold uppercase transition cursor-pointer"
                                      >
                                        Select All Pages
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          updateUserDraft(u.username, 'assignedPages', []);
                                        }}
                                        className="px-2 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-400 rounded-lg text-[9px] font-extrabold uppercase transition cursor-pointer"
                                      >
                                        Clear Selection
                                      </button>
                                    </div>
                                  </div>

                                  <div className="bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-xl text-[10px] text-amber-800 dark:text-amber-300 leading-snug font-medium flex items-start gap-2">
                                    <span className="text-xs">⚠️</span>
                                    <div>
                                      <strong>Governance Rule:</strong> When this user submits edits on any of their assigned pages, an approval request is generated and sent to users with <strong>Approval Credentials</strong> before data is incorporated into the live database.
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                                    {ALL_EDITABLE_PAGES.map((pageOpt) => {
                                      const isMaster = uDraft.role === 'admin' || uDraft.role === 'master_admin';
                                      const isIctReadOnly = uDraft.role === 'ict_user_admin';
                                      const isScopeLocked = isMaster || isIctReadOnly;
                                      const currentAssigned = uDraft.assignedPages || [];
                                      const isAssigned = isIctReadOnly ? false : (isMaster || (currentAssigned.length === 0 ? true : currentAssigned.includes(pageOpt.id)));
                                      const isExplicitlyAssigned = currentAssigned.includes(pageOpt.id);
                                      const isChanged = !isScopeLocked && (isExplicitlyAssigned !== ((u.assignedPages || []).includes(pageOpt.id)));

                                      return (
                                        <label
                                          key={pageOpt.id}
                                          className={`flex items-start gap-2 p-2.5 rounded-xl border transition ${
                                            isScopeLocked ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                                          } ${
                                            isAssigned
                                              ? 'bg-blue-50/40 dark:bg-blue-950/20 border-blue-200/80 dark:border-blue-900/40 text-slate-800 dark:text-zinc-100'
                                              : 'bg-slate-50/50 dark:bg-slate-900/20 border-slate-200/60 dark:border-slate-800 text-slate-400 dark:text-slate-500'
                                          }`}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={isAssigned}
                                            disabled={isScopeLocked}
                                            onChange={() => {
                                              if (isScopeLocked) return;
                                              let updatedList = [...(uDraft.assignedPages || ALL_EDITABLE_PAGES.map(p => p.id))];
                                              if (updatedList.includes(pageOpt.id)) {
                                                updatedList = updatedList.filter(id => id !== pageOpt.id);
                                              } else {
                                                updatedList.push(pageOpt.id);
                                              }
                                              updateUserDraft(u.username, 'assignedPages', updatedList);
                                            }}
                                            className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                          />
                                          <div className="flex-1">
                                            <div className="flex items-center justify-between">
                                              <span className="font-extrabold text-2xs text-slate-800 dark:text-zinc-100">
                                                {pageOpt.name}
                                              </span>
                                              {isMaster && (
                                                <span className="text-[8px] bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400 px-1.5 py-0.2 rounded font-extrabold uppercase">
                                                  Full Admin
                                                </span>
                                              )}
                                              {isChanged && (
                                                <span className="text-[8px] text-amber-500 font-extrabold italic">
                                                  (unsaved)
                                                </span>
                                              )}
                                            </div>
                                            <p className="text-[9px] text-slate-400 dark:text-slate-500 mt-0.5 leading-tight">
                                              {pageOpt.description}
                                            </p>
                                          </div>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* TAB 3: CREDENTIALS & PRIVILEGE STATUS */}
                            {selectedAdminTab === 'credentials' && (() => {
                              const getRoleMeta = (roleVal: User['role']) => {
                                switch (roleVal) {
                                  case 'era_approver':
                                    return { title: '🏛️ ERA Approver', badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800', desc: 'Full ERA governance power. Can approve/certify all project submissions, IPC variations, and BOQ changes.' };
                                  case 'era_editor':
                                    return { title: '✏️ ERA Editor', badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800', desc: 'ERA data entry officer. Can edit BOQ, physical progress, and contract financial data.' };
                                  case 'consultant_approver':
                                    return { title: '👔 Consultant Approver', badgeClass: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800', desc: 'Supervision consultant lead. Can review submittals and approve draft submissions. Excluded from Performance KPIs, History, Settings, and Issue Log.' };
                                  case 'consultant_editor':
                                    return { title: '📝 Consultant Editor', badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800', desc: 'Consultant site staff. Enters daily logs and staffing records. Excluded from Performance KPIs, History, Settings, and Issue Log.' };
                                  case 'contractor_editor':
                                    return { title: '🚜 Contractor Editor', badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800', desc: 'Contractor portal officer. Access restricted strictly to the Submittal Log page. All other system pages are hidden.' };
                                  case 'admin':
                                  case 'master_admin':
                                    return { title: '👑 Master Admin', badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800', desc: 'Full system administration authority across all contracts, directorates, users, and security settings.' };
                                  case 'ict_user_admin':
                                    return { title: '🛡️ ICT User Admin', badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800', desc: 'Full user access administration and unlock authority across all locked records. Strictly read-only for all project and page data.' };
                                  case 'directorate_admin':
                                    return { title: '🏢 Directorate Admin', badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 border-teal-200 dark:border-teal-800', desc: 'Admin authority scoped to assigned Program Directorate contracts and user accounts.' };
                                  case 'pmo_admin':
                                    return { title: '📁 PMO Admin', badgeClass: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800', desc: 'Admin authority scoped to assigned PMO group projects and user accounts.' };
                                  case 'approver':
                                    return { title: '⚖️ Standard Approver', badgeClass: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300 border-violet-200 dark:border-violet-800', desc: 'Reviewer role with approval credentials for certifying draft updates.' };
                                  case 'editor':
                                    return { title: '✏️ Standard Editor', badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800', desc: 'Standard data entry user. Edits assigned pages and submits changes for approval.' };
                                  default:
                                    return { title: '👁️ Executive Viewer', badgeClass: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700', desc: 'Read-only access for executive oversight, dashboards, and reporting.' };
                                }
                              };

                              const roleMeta = getRoleMeta(uDraft.role);
                              const curPw = uDraft.password || '';
                              const lenOk = curPw.length >= 8;
                              const capOk = /[A-Z]/.test(curPw);
                              const numOk = /[0-9]/.test(curPw);
                              const isAdminExempt = uDraft.role === 'admin' || uDraft.role === 'master_admin' || uDraft.role === 'ict_user_admin';

                              return (
                                <div className="space-y-4 animate-fade-in">
                                  {/* Card 1: Identity & Contact Credentials */}
                                  <div className="bg-white dark:bg-slate-850 border border-slate-150 dark:border-slate-750 p-4 rounded-2xl space-y-3 shadow-xs">
                                    <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-zinc-200 flex items-center gap-1.5">
                                        <span>👤</span> User Identity & Contact Credentials
                                      </span>
                                      <span className="text-[9px] text-slate-400 font-medium">Editable Fields</span>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                      <div>
                                        <label className="text-[10px] text-slate-400 block font-bold mb-1">Full Legal Name:</label>
                                        <input
                                          type="text"
                                          value={uDraft.fullName || ''}
                                          onChange={(e) => updateUserDraft(u.username, 'fullName', e.target.value)}
                                          placeholder="e.g. Abebe Kebede"
                                          className={`bg-white dark:bg-slate-800 text-xs py-1.5 px-2.5 border rounded-lg font-semibold w-full outline-none ${
                                            (uDraft.fullName || '') !== (u.fullName || '') ? 'border-amber-400 ring-1 ring-amber-300 text-amber-600 dark:text-amber-400 font-extrabold' : 'border-slate-200 dark:border-slate-700'
                                          }`}
                                        />
                                      </div>

                                      <div>
                                        <label className="text-[10px] text-slate-400 block font-bold mb-1">Username / System Handle:</label>
                                        <input
                                          type="text"
                                          value={uDraft.username}
                                          onChange={(e) => updateUserDraft(u.username, 'username', e.target.value)}
                                          className={`bg-white dark:bg-slate-800 text-xs py-1.5 px-2.5 border rounded-lg font-bold w-full outline-none ${
                                            uDraft.username !== u.username ? 'border-amber-400 ring-1 ring-amber-300 text-amber-600 dark:text-amber-400 font-extrabold' : 'border-slate-200 dark:border-slate-700'
                                          }`}
                                        />
                                      </div>

                                      <div>
                                        <label className="text-[10px] text-slate-400 block font-bold mb-1">Email Address:</label>
                                        <input
                                          type="email"
                                          value={uDraft.email || ''}
                                          onChange={(e) => updateUserDraft(u.username, 'email', e.target.value)}
                                          placeholder="user@era.gov.et"
                                          className={`bg-white dark:bg-slate-800 text-xs py-1.5 px-2.5 border rounded-lg font-semibold w-full outline-none ${
                                            (uDraft.email || '') !== (u.email || '') ? 'border-amber-400 ring-1 ring-amber-300 text-amber-600 dark:text-amber-400 font-extrabold' : 'border-slate-200 dark:border-slate-700'
                                          }`}
                                        />
                                      </div>

                                      <div>
                                        <label className="text-[10px] text-slate-400 block font-bold mb-1">Phone Number:</label>
                                        <input
                                          type="text"
                                          value={uDraft.phone || ''}
                                          onChange={(e) => updateUserDraft(u.username, 'phone', e.target.value)}
                                          placeholder="+251 91 123 4567"
                                          className={`bg-white dark:bg-slate-800 text-xs py-1.5 px-2.5 border rounded-lg font-semibold w-full outline-none ${
                                            (uDraft.phone || '') !== (u.phone || '') ? 'border-amber-400 ring-1 ring-amber-300 text-amber-600 dark:text-amber-400 font-extrabold' : 'border-slate-200 dark:border-slate-700'
                                          }`}
                                        />
                                      </div>
                                    </div>
                                  </div>

                                  {/* Card 2: Authentication Passcode & Access Status */}
                                  <div className="bg-white dark:bg-slate-850 border border-slate-150 dark:border-slate-750 p-4 rounded-2xl space-y-3 shadow-xs">
                                    <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-zinc-200 flex items-center gap-1.5">
                                        <span>🔐</span> Authentication Security & Access Status
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                                      <div>
                                        <label className="text-[10px] text-slate-400 block font-bold mb-1">Credential Account Status:</label>
                                        <select
                                          value={uDraft.status || 'Active'}
                                          onChange={(e) => updateUserDraft(u.username, 'status', e.target.value)}
                                          className={`bg-white dark:bg-slate-800 text-xs py-1.5 px-2 border rounded-lg font-bold w-full outline-none ${
                                            (uDraft.status || 'Active') !== (u.status || 'Active') ? 'border-amber-400 ring-1 ring-amber-300' : 'border-slate-200 dark:border-slate-700'
                                          }`}
                                        >
                                          <option value="Active">🟢 Active (Access Granted)</option>
                                          <option value="Inactive">🔴 Inactive (Account Suspended)</option>
                                        </select>
                                      </div>

                                      <div>
                                        <label className="text-[10px] text-slate-400 block font-bold mb-1">Account Approval State:</label>
                                        {uDraft.isPendingApproval || u.isPendingApproval ? (
                                          <div className="flex items-center justify-between bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-1.5 rounded-lg">
                                            <span className="text-[10px] font-extrabold text-amber-700 dark:text-amber-300">⏳ Pending Admin Approval</span>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                updateUserDraft(u.username, 'isPendingApproval', false as any);
                                                updateUserDraft(u.username, 'status', 'Active');
                                                updateUserDraft(u.username, 'approvedBy', currentUserObj?.username || 'Admin');
                                                updateUserDraft(u.username, 'approvedAt', new Date().toISOString());
                                              }}
                                              className="text-[9px] font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-0.5 rounded cursor-pointer transition"
                                            >
                                              ✓ Approve & Activate
                                            </button>
                                          </div>
                                        ) : (
                                          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-1.5 rounded-lg text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                                            <span>✓</span> Fully Approved & Certified
                                          </div>
                                        )}
                                      </div>

                                      <div>
                                        <label className="text-[10px] text-slate-400 block font-bold mb-1">Passcode / Secret Key:</label>
                                        <div className="relative">
                                          <input
                                            type={visiblePasswords[u.username] ? 'text' : 'password'}
                                            value={uDraft.password || ''}
                                            onChange={(e) => updateUserDraft(u.username, 'password', e.target.value)}
                                            className={`bg-white dark:bg-slate-800 text-xs py-1.5 pl-2.5 pr-8 border rounded-lg font-bold w-full outline-none ${
                                              uDraft.password !== u.password ? 'border-amber-400 ring-1 ring-amber-300 text-amber-600 dark:text-amber-400' : 'border-slate-200 dark:border-slate-700'
                                            }`}
                                            placeholder="Enter passcode"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => setVisiblePasswords(prev => ({ ...prev, [u.username]: !prev[u.username] }))}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-650 p-0.5 cursor-pointer"
                                            title={visiblePasswords[u.username] ? "Hide password" : "Show password"}
                                          >
                                            {visiblePasswords[u.username] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                          </button>
                                        </div>
                                      </div>
                                    </div>

                                    {/* Password Quality Checker Box */}
                                    <div className="bg-slate-50 dark:bg-slate-900/60 p-2.5 rounded-xl border border-slate-150 dark:border-slate-800 text-[10px] space-y-1">
                                      <p className="font-extrabold text-slate-600 dark:text-slate-300 uppercase tracking-wide">
                                        Password Security Requirement Checklist:
                                      </p>
                                      {isAdminExempt ? (
                                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                          ✓ Administrator roles are exempt from standard complexity constraints.
                                        </span>
                                      ) : (
                                        <div className="flex items-center gap-3 flex-wrap">
                                          <span className={`font-extrabold flex items-center gap-0.5 ${lenOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                                            {lenOk ? '✓' : '✗'} Min 8 Characters
                                          </span>
                                          <span className={`font-extrabold flex items-center gap-0.5 ${capOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                                            {capOk ? '✓' : '✗'} 1+ Uppercase Letter
                                          </span>
                                          <span className={`font-extrabold flex items-center gap-0.5 ${numOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                                            {numOk ? '✓' : '✗'} 1+ Number
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Card 3: Privilege Role & Approval Authority Governance */}
                                  <div className="bg-white dark:bg-slate-850 border border-slate-150 dark:border-slate-750 p-4 rounded-2xl space-y-3 shadow-xs">
                                    <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-zinc-200 flex items-center gap-1.5">
                                        <span>🛡️</span> Privilege Role & Approval Authority Governance
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                      <div>
                                        <label className="text-[10px] text-slate-400 block font-bold mb-1">Assign Privilege Role:</label>
                                        <select
                                          value={uDraft.role}
                                          onChange={(e) => updateUserDraft(u.username, 'role', e.target.value as User['role'])}
                                          className={`bg-white dark:bg-slate-800 text-xs py-1.5 px-2 border rounded-lg font-bold w-full outline-none ${
                                            uDraft.role !== u.role ? 'border-amber-400 ring-1 ring-amber-300' : 'border-slate-200 dark:border-slate-700'
                                          }`}
                                        >
                                          <option value="era_approver">🏛️ ERA Approver</option>
                                          <option value="era_editor">✏️ ERA Editor</option>
                                          <option value="consultant_approver">👔 Consultant Approver</option>
                                          <option value="consultant_editor">📝 Consultant Editor</option>
                                          <option value="contractor_editor">🚜 Contractor Editor (Submittal Log Only)</option>
                                          <option value="editor">Standard Editor</option>
                                          <option value="viewer">Viewer</option>
                                          <option value="approver">Standard Approver</option>
                                          {(currentUserObj?.role === 'master_admin' || currentUserObj?.role === 'admin' || currentUserObj?.role === 'ict_user_admin' || currentUserObj?.username === 'proj_1781786415663') && (
                                            <>
                                              <option value="admin">Admin</option>
                                              <option value="master_admin">Master Admin</option>
                                              <option value="ict_user_admin">ICT User Admin (Unlock & User Access Only)</option>
                                              <option value="cpm_admin">CPM Admin (All Projects)</option>
                                              <option value="directorate_admin">Directorate Admin</option>
                                            </>
                                          )}
                                          {(currentUserObj?.role === 'master_admin' || currentUserObj?.role === 'admin' || currentUserObj?.role === 'ict_user_admin' || currentUserObj?.role === 'directorate_admin' || currentUserObj?.username === 'proj_1781786415663') && (
                                            <option value="pmo_admin">PMO Admin</option>
                                          )}
                                        </select>
                                      </div>

                                      {/* Approval Credential Authority Switch */}
                                      <div className="flex flex-col justify-center">
                                        <label className="text-[10px] text-slate-400 block font-bold mb-1">Approval Authority Credential:</label>
                                        <label className="flex items-center gap-2 cursor-pointer bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700/60 p-2 rounded-xl">
                                          <input
                                            type="checkbox"
                                            checked={!!uDraft.hasApprovalCredential}
                                            onChange={(e) => updateUserDraft(u.username, 'hasApprovalCredential', e.target.checked as any)}
                                            className="w-4 h-4 text-purple-600 rounded cursor-pointer"
                                          />
                                          <div>
                                            <span className="text-xs font-bold text-slate-800 dark:text-zinc-100 flex items-center gap-1">
                                              🛡️ Has Official Approval Credential
                                            </span>
                                            <p className="text-[9px] text-slate-450 dark:text-slate-400">
                                              Authorizes user to sign off and approve submitted draft changes.
                                            </p>
                                          </div>
                                        </label>
                                      </div>
                                    </div>

                                    {/* Role Capabilities Explanation Banner */}
                                    <div className={`p-3 rounded-xl border ${roleMeta.badgeClass} space-y-1`}>
                                      <div className="flex items-center justify-between">
                                        <span className="text-xs font-extrabold uppercase tracking-wide">
                                          Role Profile: {roleMeta.title}
                                        </span>
                                      </div>
                                      <p className="text-[10px] leading-relaxed opacity-90">
                                        {roleMeta.desc}
                                      </p>
                                    </div>
                                  </div>

                                  {/* Card 4: Hierarchy & Organizational Credentials */}
                                  {uDraft.role !== 'master_admin' && uDraft.role !== 'ict_user_admin' && uDraft.role !== 'admin' && (
                                    <div className="bg-white dark:bg-slate-850 border border-slate-150 dark:border-slate-750 p-4 rounded-2xl space-y-3 shadow-xs">
                                      <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-zinc-200 flex items-center gap-1.5">
                                          <span>🏢</span> Organizational Scope & Hierarchy
                                        </span>
                                      </div>

                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                        {uDraft.role !== 'pmo_admin' && (
                                          <div>
                                            <label className="text-[10px] text-slate-400 block font-bold mb-1">Assigned Directorate:</label>
                                            {isDirAdmin || isPmoAdmin ? (
                                              <input 
                                                type="text" 
                                                disabled 
                                                value={currentUserObj?.assignedDirectorate || uDraft.assignedDirectorate || 'Southern'} 
                                                className="bg-slate-100 dark:bg-slate-800/60 text-xs py-1.5 px-2 border border-slate-200 dark:border-slate-700 rounded-lg font-bold w-full text-slate-600 dark:text-slate-400 cursor-not-allowed"
                                              />
                                            ) : (
                                              <select 
                                                value={uDraft.assignedDirectorate || ''}
                                                onChange={(e) => updateUserDraft(u.username, 'assignedDirectorate', e.target.value || undefined)}
                                                className={`bg-white dark:bg-slate-800 text-xs py-1.5 px-2 border rounded-lg font-bold w-full outline-none ${
                                                  uDraft.assignedDirectorate !== u.assignedDirectorate ? 'border-amber-400 ring-1 ring-amber-300 text-amber-600 dark:text-amber-400' : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-zinc-100'
                                                }`}
                                              >
                                                <option value="">-- None / All --</option>
                                                {programDirectorates.map((d, dIdx) => <option key={`udraft-dir-${d}-${dIdx}`} value={d}>{d}</option>)}
                                              </select>
                                            )}
                                          </div>
                                        )}

                                        {uDraft.role !== 'directorate_admin' && (
                                          <div>
                                            <label className="text-[10px] text-slate-400 block font-bold mb-1">Assigned PMO Group:</label>
                                            {isPmoAdmin ? (
                                              <input 
                                                type="text" 
                                                disabled 
                                                value={currentUserObj?.assignedPmo || uDraft.assignedPmo || 'PMO 1'} 
                                                className="bg-slate-100 dark:bg-slate-800/60 text-xs py-1.5 px-2 border border-slate-200 dark:border-slate-700 rounded-lg font-bold w-full text-slate-600 dark:text-slate-400 cursor-not-allowed"
                                              />
                                            ) : (
                                              <select 
                                                value={uDraft.assignedPmo || ''}
                                                onChange={(e) => updateUserDraft(u.username, 'assignedPmo', e.target.value || undefined)}
                                                className={`bg-white dark:bg-slate-800 text-xs py-1.5 px-2 border rounded-lg font-bold w-full outline-none ${
                                                  uDraft.assignedPmo !== u.assignedPmo ? 'border-amber-400 ring-1 ring-amber-300 text-amber-600 dark:text-amber-400' : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-zinc-100'
                                                }`}
                                              >
                                                <option value="">-- None / All --</option>
                                                {pmos.map((p, pIdx) => <option key={`udraft-pmo-${p}-${pIdx}`} value={p}>{p}</option>)}
                                              </select>
                                            )}
                                          </div>
                                        )}
                                      </div>

                                      {/* Quick Navigation summary badges */}
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                                        <button
                                          type="button"
                                          onClick={() => setSelectedAdminTab('projects')}
                                          className="p-2 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/40 dark:hover:bg-slate-900 border border-slate-200 dark:border-slate-700/60 rounded-xl text-left cursor-pointer transition flex items-center justify-between"
                                        >
                                          <div>
                                            <span className="text-[10px] text-slate-400 font-bold block uppercase">Project Contracts</span>
                                            <span className="text-xs font-black text-slate-800 dark:text-zinc-100">
                                              {uDraft.accessibleProjects?.length || 0} Contracts Whitelisted
                                            </span>
                                          </div>
                                          <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400">Configure ➔</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => setSelectedAdminTab('pages')}
                                          className="p-2 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/40 dark:hover:bg-slate-900 border border-slate-200 dark:border-slate-700/60 rounded-xl text-left cursor-pointer transition flex items-center justify-between"
                                        >
                                          <div>
                                            <span className="text-[10px] text-slate-400 font-bold block uppercase">Authorized Pages</span>
                                            <span className="text-xs font-black text-slate-800 dark:text-zinc-100">
                                              {uDraft.assignedPages?.length || 0} Pages Authorized
                                            </span>
                                          </div>
                                          <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400">Configure ➔</span>
                                        </button>
                                      </div>
                                    </div>
                                  )}

                                  {/* Card 5: Audit & Credential Issuance Provenance */}
                                  <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl space-y-2.5">
                                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-zinc-200 flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2 block">
                                      <span>📜</span> Audit & Credential Issuance Provenance
                                    </span>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-[10px]">
                                      <div>
                                        <span className="text-slate-400 block font-bold">Credential Issuer:</span>
                                        <span className="font-mono font-bold text-slate-800 dark:text-zinc-200">
                                          {u.assignedBy || 'System Administrator'}
                                        </span>
                                      </div>

                                      <div>
                                        <span className="text-slate-400 block font-bold">Registration Date:</span>
                                        <span className="font-mono font-bold text-slate-800 dark:text-zinc-200">
                                          {u.registeredAt ? new Date(u.registeredAt).toLocaleString() : 'Pre-configured System Seed'}
                                        </span>
                                      </div>

                                      <div>
                                        <span className="text-slate-400 block font-bold">Approved By & Timestamp:</span>
                                        <span className="font-mono font-bold text-slate-800 dark:text-zinc-200">
                                          {u.approvedBy ? `${u.approvedBy} (${new Date(u.approvedAt || '').toLocaleDateString()})` : (u.isPendingApproval ? '⏳ Awaiting Admin Approval' : 'System Default Approval')}
                                        </span>
                                      </div>

                                      <div>
                                        <span className="text-slate-400 block font-bold">Registered IP Address:</span>
                                        <span className="font-mono font-bold text-slate-800 dark:text-zinc-200">
                                          {u.ipAddress || '192.168.1.10 (Static)'}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* TAB 4: SECURITY & ADMIN APPROVAL GOVERNANCE */}
                            {selectedAdminTab === 'activities' && (
                              <div className="space-y-3 animate-fade-in">
                                <div className="bg-white dark:bg-slate-850 border border-slate-150 dark:border-slate-750 p-3.5 rounded-2xl space-y-3.5">
                                  {isPending && (
                                    <div className="bg-amber-500/10 dark:bg-amber-500/5 border border-amber-500/20 rounded-2xl p-3 flex flex-col sm:flex-row justify-between items-center gap-2">
                                      <div className="text-[11px] text-amber-700 dark:text-amber-400 text-left font-semibold">
                                        <p className="font-extrabold uppercase tracking-wide">🆕 Self-Registration Pending</p>
                                        <p className="text-[10px] text-slate-500 mt-0.5 leading-snug font-medium">
                                          User requested registration. Review credentials, assign project access, and approve account.
                                        </p>
                                      </div>
                                      <div className="flex gap-1.5 shrink-0 w-full sm:w-auto justify-end">
                                        <button
                                          type="button"
                                          onClick={() => handleApproveUserImmediately(u.username)}
                                          className="w-full sm:w-auto px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-2xs font-extrabold uppercase transition shadow-sm cursor-pointer"
                                        >
                                          ✓ Approve & Activate
                                        </button>
                                      </div>
                                    </div>
                                  )}

                                  <div className="space-y-3">
                                    <span className="text-[10px] text-slate-450 dark:text-slate-400 block font-bold uppercase tracking-wider">
                                      Admin Approval & Credential Access Governance
                                    </span>

                                    <div className="p-3.5 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200/60 dark:border-slate-800 space-y-3 text-xs">
                                      <div className="flex items-center justify-between">
                                        <span className="font-bold text-slate-700 dark:text-slate-200 text-xs">
                                          Account Approval Status:
                                        </span>
                                        {isPending ? (
                                          <span className="bg-amber-500 text-white text-[9px] px-2 py-0.5 rounded font-black uppercase tracking-wider animate-pulse">
                                            Pending Admin Approval
                                          </span>
                                        ) : (
                                          <span className="bg-emerald-500 text-white text-[9px] px-2 py-0.5 rounded font-black uppercase tracking-wider">
                                            Approved & Authorized
                                          </span>
                                        )}
                                      </div>

                                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed font-medium">
                                        Only users who have been explicitly approved by an Administrator can access the website and system pages based on their assigned credentials, roles, and project scopes.
                                      </p>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Individual Draft Save/Discard */}
                            {hasChanges && (
                              <div className="flex justify-between items-center bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/40 p-2.5 rounded-2xl animate-fade-in shadow-sm">
                                <span className="text-[10px] text-amber-700 dark:text-amber-400 font-extrabold flex items-center gap-1">
                                  ⚠️ Unsaved edits on {u.username}
                                </span>
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => discardUserDraft(u.username)}
                                    className="px-2.5 py-1 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-zinc-200 font-black rounded-lg text-2xs uppercase transition cursor-pointer"
                                  >
                                    Discard
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => saveUserDraft(u.username)}
                                    className="px-3.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-lg text-2xs uppercase transition shadow-xs flex items-center gap-1 cursor-pointer"
                                  >
                                    💾 Save User
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Danger Zone: Remove / Delete User */}
                            {u.username !== currentUserObj?.username && u.username !== 'ersidoabay' && (
                              <div className="flex justify-between items-center bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 p-2.5 rounded-2xl shadow-sm mt-3">
                                <span className="text-[10px] text-rose-700 dark:text-rose-400 font-extrabold flex items-center gap-1">
                                  🚨 Danger Zone
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveOrDeleteUser(u.username)}
                                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-black rounded-lg text-2xs uppercase transition shadow-xs flex items-center gap-1 cursor-pointer"
                                >
                                  {currentUserObj?.role === 'admin' || currentUserObj?.role === 'master_admin' || currentUserObj?.role === 'ict_user_admin' || currentUserObj?.username === 'proj_1781786415663' 
                                    ? '🗑️ Permanently Delete User' 
                                    : currentUserObj?.role === 'directorate_admin' 
                                      ? '🚫 Remove from Directorate' 
                                      : currentUserObj?.role === 'pmo_admin' 
                                        ? '🚫 Remove from PMO' 
                                        : '🚫 Remove User'}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })() : (
                        <div className="h-full flex flex-col items-center justify-center text-center p-8 bg-slate-50/50 dark:bg-slate-900/10 rounded-2xl border border-dashed border-slate-250 dark:border-slate-800/80">
                          <span className="text-3xl">👈</span>
                          <p className="text-xs font-bold text-slate-650 dark:text-slate-350 mt-2.5 max-w-xs">
                            Select a user name button on the left panel to configure their credentials and project authorizations.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* PMOs and Program Directorates management (hidden for ICT User Admin) */}
            {!isIctUserAdmin(currentUserObj) && (
            <>
            <div className="border-t border-slate-150 dark:border-slate-700/60 pt-4 space-y-4">
              <div className="flex justify-between items-center">
                <h4 className="text-xs font-extrabold text-slate-800 dark:text-zinc-100 uppercase tracking-wider flex items-center gap-1.5">
                  🏢 Program Directorates & PMO Management
                </h4>
                {currentUserObj?.role === 'pmo_admin' && (
                  <span className="text-[10px] text-slate-450 dark:text-slate-400 italic">
                    Assigned PMO: <strong>{currentUserObj?.assignedPmo}</strong> ({currentUserObj?.assignedDirectorate})
                  </span>
                )}
              </div>

              {currentUserObj?.role === 'pmo_admin' ? (
                <div className="p-3.5 bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400">
                  <p>
                    You are administering <strong>{currentUserObj?.assignedPmo}</strong> under the <strong>{currentUserObj?.assignedDirectorate}</strong> Directorate. Project creation, user management, and contract credentials under your PMO can be configured above. Directorate architecture is administered by Directorate Admins and Master Admins.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Program Directorates */}
                  <div className="bg-slate-50 dark:bg-slate-900/40 p-3 rounded-2xl border border-slate-150 dark:border-slate-700/60 space-y-2.5">
                    <span className="text-2xs font-extrabold text-slate-400 uppercase tracking-wider block">
                      Program Directorates {currentUserObj?.role === 'directorate_admin' ? '(Read Only)' : ''}
                    </span>
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                      {programDirectorates.map((pd, pdIdx) => {
                        const isEditing = editingPd === pd;
                        const canManageDir = currentUserObj?.role === 'admin' || currentUserObj?.role === 'master_admin' || currentUserObj?.username === 'proj_1781786415663';

                        return isEditing && canManageDir ? (
                          <div key={`edit-pd-badge-${pd}-${pdIdx}`} className="inline-flex items-center gap-1.5 bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 rounded-lg text-2xs font-bold border border-indigo-200 dark:border-indigo-900">
                            <input
                              type="text"
                              value={editingPdVal}
                              onChange={(e) => setEditingPdVal(e.target.value)}
                              className="bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-700 rounded px-1 py-0.5 text-2xs font-bold outline-none max-w-[90px] text-slate-850 dark:text-zinc-100"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  handleEditDirectorate(pd, editingPdVal);
                                  setEditingPd(null);
                                } else if (e.key === 'Escape') {
                                  setEditingPd(null);
                                }
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                handleEditDirectorate(pd, editingPdVal);
                                setEditingPd(null);
                              }}
                              className="text-emerald-600 hover:text-emerald-800 font-extrabold text-xs cursor-pointer"
                              title="Save"
                            >
                              ✓
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPd(null)}
                              className="text-rose-500 hover:text-rose-700 font-extrabold text-xs cursor-pointer"
                              title="Cancel"
                            >
                              ×
                            </button>
                          </div>
                        ) : (
                          <span key={`pd-badge-${pd}-${pdIdx}`} className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-2xs font-bold border ${
                            currentUserObj?.assignedDirectorate === pd
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400 border-indigo-150 dark:border-indigo-900/50'
                          }`}>
                            <span>{pd}</span>
                            {canManageDir && (
                              <div className="flex items-center gap-1 ml-0.5 border-l border-indigo-200 dark:border-indigo-900 pl-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPd(pd);
                                    setEditingPdVal(pd);
                                  }}
                                  className="text-blue-500 hover:text-blue-750 font-bold text-2xs cursor-pointer"
                                  title="Edit Directorate Name"
                                >
                                  ✏️
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (programDirectorates.length <= 1) {
                                      alert("Cannot delete the last directorate.");
                                      return;
                                    }
                                    handleDeleteDirectorate(pd);
                                  }}
                                  className="text-rose-500 hover:text-rose-700 font-bold text-xs cursor-pointer"
                                  title="Delete Directorate"
                                >
                                  ×
                                </button>
                              </div>
                            )}
                          </span>
                        );
                      })}
                    </div>

                    {(currentUserObj?.role === 'admin' || currentUserObj?.role === 'master_admin' || currentUserObj?.username === 'proj_1781786415663') && (
                      <form onSubmit={(e) => {
                        e.preventDefault();
                        const frm = e.target as any;
                        const val = frm.newPd.value.trim();
                        if (!val) return;
                        handleAddDirectorate(val);
                        frm.reset();
                      }} className="flex gap-1.5">
                        <input
                          required
                          name="newPd"
                          type="text"
                          placeholder="New Directorate"
                          className="bg-white dark:bg-slate-800 text-xs px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-lg flex-1 text-slate-850 dark:text-zinc-100 outline-none focus:border-indigo-500"
                        />
                        <button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg px-3 text-xs font-bold uppercase shrink-0">
                          Add
                        </button>
                      </form>
                    )}
                  </div>

                  {/* PMO */}
                  <div className="bg-slate-50 dark:bg-slate-900/40 p-3 rounded-2xl border border-slate-150 dark:border-slate-700/60 space-y-2.5">
                    <span className="text-2xs font-extrabold text-slate-400 uppercase tracking-wider block">PMO Groupings</span>
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                      {pmos.map((p, pIdx) => {
                        const isEditing = editingPmo === p;
                        return isEditing ? (
                          <div key={`edit-pmo-badge-${p}-${pIdx}`} className="inline-flex items-center gap-1.5 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded-lg text-2xs font-bold border border-purple-200 dark:border-purple-900">
                            <input
                              type="text"
                              value={editingPmoVal}
                              onChange={(e) => setEditingPmoVal(e.target.value)}
                              className="bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-700 rounded px-1 py-0.5 text-2xs font-bold outline-none max-w-[90px] text-slate-850 dark:text-zinc-100"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  handleEditPmo(p, editingPmoVal);
                                  setEditingPmo(null);
                                } else if (e.key === 'Escape') {
                                  setEditingPmo(null);
                                }
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                handleEditPmo(p, editingPmoVal);
                                setEditingPmo(null);
                              }}
                              className="text-emerald-600 hover:text-emerald-800 font-extrabold text-xs cursor-pointer"
                              title="Save"
                            >
                              ✓
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPmo(null)}
                              className="text-rose-500 hover:text-rose-700 font-extrabold text-xs cursor-pointer"
                              title="Cancel"
                            >
                              ×
                            </button>
                          </div>
                        ) : (
                          <span key={`pmo-badge-${p}-${pIdx}`} className="inline-flex items-center gap-1.5 bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400 px-2 py-1 rounded-lg text-2xs font-bold border border-purple-150 dark:border-purple-900/50">
                            <span>{p}</span>
                            <div className="flex items-center gap-1 ml-0.5 border-l border-purple-200 dark:border-purple-900 pl-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPmo(p);
                                  setEditingPmoVal(p);
                                }}
                                className="text-blue-500 hover:text-blue-750 font-bold text-2xs cursor-pointer"
                                title="Edit PMO Name"
                              >
                                ✏️
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (pmos.length <= 1) {
                                    alert("Cannot delete the last PMO.");
                                    return;
                                  }
                                  handleDeletePmo(p);
                                }}
                                className="text-rose-500 hover:text-rose-700 font-bold text-xs cursor-pointer"
                                title="Delete PMO"
                              >
                                ×
                              </button>
                            </div>
                          </span>
                        );
                      })}
                    </div>

                    <form onSubmit={(e) => {
                      e.preventDefault();
                      const frm = e.target as any;
                      const val = frm.newPmo.value.trim();
                      if (!val) return;
                      handleAddPmo(val);
                      frm.reset();
                    }} className="flex gap-1.5">
                      <input
                        required
                        name="newPmo"
                        type="text"
                        placeholder="New PMO"
                        className="bg-white dark:bg-slate-800 text-xs px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-lg flex-1 text-slate-850 dark:text-zinc-100 outline-none focus:border-purple-500"
                      />
                      <button type="submit" className="bg-purple-600 hover:bg-purple-700 text-white rounded-lg px-3 text-xs font-bold uppercase shrink-0">
                        Add
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>

            {/* Firebase Cloud Firestore Live Sync Manager */}
            <div className="border-t border-slate-150 dark:border-slate-700/60 pt-4 space-y-4">
              <h4 className="text-xs font-extrabold text-slate-800 dark:text-zinc-100 uppercase tracking-wider block flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400">
                  <Database className="w-4 h-4" /> ⚡ Standalone Firebase Cloud Firestore Sync
                </span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${!syncSuspended ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400' : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400'}`}>
                  {!syncSuspended ? (
                    <>
                      <Wifi className="w-2.5 h-2.5 animate-pulse" /> Live Syncing
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-2.5 h-2.5" /> Paused (Rate Control)
                    </>
                  )}
                </span>
              </h4>

              <div className="bg-slate-50 dark:bg-slate-900/40 p-3.5 rounded-2xl border border-slate-150 dark:border-slate-700/60 space-y-3">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isSyncAutoSuspendDisabled}
                      onChange={(e) => handleToggleSyncAutoSuspend(e.target.checked)}
                      className="w-3.5 h-3.5 text-indigo-600 border-slate-300 dark:border-slate-700 rounded focus:ring-indigo-500"
                    />
                    <div className="text-2xs font-semibold text-slate-700 dark:text-slate-300">
                      <span className="block font-bold">Continuous Sync Mode</span>
                      <span className="block text-[10px] text-slate-400 font-normal">Keep active sync to Firebase Cloud Firestore</span>
                    </div>
                  </label>

                  <button
                    type="button"
                    onClick={handleManualReactivateSync}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-3 py-1.5 text-2xs font-bold uppercase cursor-pointer transition shadow-sm"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Force Reactivate Live Sync
                  </button>
                </div>

                {syncSuspended && (
                  <div className="bg-amber-50/50 dark:bg-amber-950/10 border border-amber-100 dark:border-amber-900/40 rounded-xl p-2.5 text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <p className="leading-snug">
                      <strong>Sync paused:</strong> Sync rate control engaged. Click <strong>Force Reactivate Live Sync</strong> or enable <strong>Continuous Sync Mode</strong> to resume active multi-location sync.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Real-time Firebase Firestore Sync Manager */}
            <div className="border-t border-slate-150 dark:border-slate-700/60 pt-4 space-y-4">
              <h4 className="text-xs font-extrabold text-slate-800 dark:text-zinc-100 uppercase tracking-wider block flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
                  <Database className="w-4 h-4" /> ⚡️ Firebase Cloud Firestore Sync Manager
                </span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${isOnline ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-400'}`}>
                  {isOnline ? (
                    <>
                      <Wifi className="w-2.5 h-2.5" /> Online
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-2.5 h-2.5" /> Offline
                    </>
                  )}
                </span>
              </h4>

              <div className="bg-slate-50 dark:bg-slate-900/40 p-3.5 rounded-2xl border border-slate-150 dark:border-slate-700/60 space-y-3">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                  <div className="text-2xs font-semibold text-slate-500 dark:text-slate-400 space-y-0.5">
                    <p>
                      <strong>Local Offline Queue:</strong>{' '}
                      <span className={`font-mono px-1.5 py-0.5 rounded text-xs font-bold ${offlineQueueLength > 0 ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400' : 'bg-slate-100 text-slate-750 dark:bg-slate-800 dark:text-slate-300'}`}>
                        {offlineQueueLength} updates pending
                      </span>
                    </p>
                    {lastSyncTime && <p>Last Queue Sync attempt: <span className="font-mono text-slate-700 dark:text-slate-300">{lastSyncTime}</span></p>}
                  </div>

                  <div className="flex flex-wrap gap-2 w-full sm:w-auto font-bold text-xs">
                    <button
                      type="button"
                      disabled={isSyncingQueue || !isOnline}
                      onClick={triggerOfflineQueueSync}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl px-3 py-1.5 text-2xs font-bold uppercase cursor-pointer transition shadow-sm"
                    >
                      <RefreshCw className={`w-3 h-3 ${isSyncingQueue ? 'animate-spin' : ''}`} />
                      {isSyncingQueue ? 'Syncing...' : 'Sync Now'}
                    </button>
                    <button
                      type="button"
                      disabled={isBatchSyncing || !isOnline || offlineQueueLength === 0}
                      onClick={handleBatchSyncNow}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 disabled:opacity-50 text-white rounded-xl px-3 py-1.5 text-2xs font-bold uppercase cursor-pointer transition shadow-sm"
                      title="Force manual high-priority transmission of all offline queue changes directly to Firebase Firestore"
                    >
                      <Zap className={`w-3 h-3 ${isBatchSyncing ? 'animate-bounce' : ''}`} />
                      {isBatchSyncing ? 'Batching...' : 'Batch Sync Now'}
                    </button>
                    <button
                      type="button"
                      onClick={fetchSyncLogs}
                      className="bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl px-2.5 py-1.5 text-2xs font-bold uppercase shrink-0 text-slate-700 dark:text-zinc-200 cursor-pointer transition shadow-sm inline-flex items-center gap-1"
                      title="Refresh Logs"
                    >
                      <RefreshCw className="w-3 h-3" /> Refresh
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearSyncLogs();
                        fetchSyncLogs();
                      }}
                      className="bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 rounded-xl px-2.5 py-1.5 text-2xs font-bold uppercase shrink-0 text-rose-700 dark:text-rose-300 cursor-pointer transition shadow-sm inline-flex items-center gap-1"
                      title="Clear Event Logs"
                    >
                      <Trash2 className="w-3 h-3" /> Clear
                    </button>
                  </div>
                </div>

                {/* Database Sync Diagnostics Logs */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-2xs font-extrabold text-slate-400 uppercase tracking-wider block">Real-Time Sync Event & Diagnostics Logs</span>
                    <span className="text-[10px] font-medium text-slate-400 font-mono">{syncLogs.length} events</span>
                  </div>
                  <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-850 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                    {syncLogs.length === 0 ? (
                      <p className="text-center py-6 text-2xs text-slate-400 font-medium font-mono">No synchronization events recorded yet.</p>
                    ) : (
                      syncLogs.map((log, lIdx) => {
                        let statusColor = 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/20 dark:text-emerald-400 dark:border-emerald-900';
                        if (log.status === 'validation_failed') statusColor = 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/20 dark:text-amber-400 dark:border-amber-900';
                        if (log.status === 'server_error') statusColor = 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/20 dark:text-rose-400 dark:border-rose-900';
                        if (log.status === 'offline_queued') statusColor = 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/20 dark:text-blue-400 dark:border-blue-900';
                        if (log.status === 'deleted') statusColor = 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

                        return (
                          <div key={`slog-${log.id || lIdx}-${lIdx}`} className="p-2.5 space-y-1 text-2xs">
                            <div className="flex justify-between items-center">
                              <span className="font-mono text-slate-400 text-[10px]">{new Date(log.createdAt).toLocaleString()}</span>
                              <span className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold uppercase ${statusColor}`}>
                                {log.status?.replace('_', ' ')}
                              </span>
                            </div>
                            <div className="flex justify-between items-center gap-2">
                              <span className="font-bold text-slate-700 dark:text-zinc-200">
                                {log.recordType?.toUpperCase()} {log.recordId ? `(${log.recordId})` : ''}
                              </span>
                              {log.ipAddress && <span className="font-mono text-slate-400 text-[10px]">IP: {log.ipAddress}</span>}
                            </div>
                            {log.details && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                {log.details}
                              </p>
                            )}
                            {log.errorMessage && (
                              <p className="font-mono text-[10px] text-rose-500 bg-rose-50/50 dark:bg-rose-950/10 p-1.5 rounded border border-rose-100 dark:border-rose-950/30">
                                {log.errorMessage}
                              </p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
            </>
            )}
            </div>

            {/* Sticky Action Footer */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-750 bg-slate-50 dark:bg-slate-900/60 flex flex-col sm:flex-row justify-between items-center gap-3 shrink-0">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {Object.keys(editedUsers).some(un => hasUserChanges(un)) ? (
                  <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1.5 font-bold">
                    <span className="animate-pulse text-amber-500">⚠️</span> {Object.keys(editedUsers).filter(un => hasUserChanges(un)).length} update(s) pending save
                  </span>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                    <span>✓</span> All configurations are saved and synced
                  </span>
                )}
              </div>
              
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdmin(false);
                    const updatedProjects = [...projects];
                    setProjects(updatedProjects);
                  }}
                  className="px-3.5 py-1.5 border border-slate-200 dark:border-slate-750 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-2xs font-extrabold text-slate-600 dark:text-zinc-200 uppercase transition cursor-pointer"
                >
                  Close Window
                </button>

                {Object.keys(editedUsers).some(un => hasUserChanges(un)) && (
                  <>
                    <button
                      type="button"
                      onClick={discardAllUserDrafts}
                      className="px-3.5 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-650 text-slate-750 dark:text-zinc-200 rounded-xl text-2xs font-extrabold uppercase transition cursor-pointer"
                    >
                      Discard All
                    </button>
                    <button
                      type="button"
                      onClick={saveAllUserDrafts}
                      className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-2xs font-extrabold uppercase transition shadow-md flex items-center gap-1.5 cursor-pointer transform hover:scale-[1.01]"
                    >
                      💾 Save All Changes
                    </button>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* Approvals Modal Overlay (Scoped strictly to current project) */}
      {showApprovals && hasApprovalCredentials(currentUserObj) && currentProject && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 animate-fade-in">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`w-full ${expandedApprovalId ? 'max-w-5xl' : 'max-w-2xl'} transition-all duration-300 bg-white dark:bg-slate-800 rounded-3xl p-5 border border-slate-150 dark:border-slate-700/60 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto`}
          >
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-black px-2 py-0.5 rounded-full border border-amber-300 dark:border-amber-700">
                    Project-Specific
                  </span>
                  <h3 className="font-bold text-sm text-slate-850 dark:text-zinc-100 uppercase tracking-wide">
                    Approval Requests — {currentProject.name}
                  </h3>
                </div>
                <p className="text-[10px] text-slate-400 font-medium mt-1">
                  Review side-by-side audit comparing <strong className="text-rose-600 dark:text-rose-400">Current State (Live Baseline)</strong> vs <strong className="text-emerald-600 dark:text-emerald-400">Requested Changes (Submitted Draft)</strong> for {currentProject.name} only.
                </p>
              </div>
              <button 
                onClick={() => setShowApprovals(false)}
                className="text-xs font-bold text-slate-400 hover:text-slate-650 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-4">
              {currentProjectPendingApprovals.map((a, aIdx) => (
                <div key={`papp-${a.id || aIdx}-${aIdx}`} className="p-3.5 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl text-xs space-y-3 shadow-sm">
                  <div className="flex justify-between items-center flex-wrap gap-2 text-2xs text-slate-400 font-bold border-b border-slate-200/60 dark:border-slate-800/80 pb-2">
                    <span className="text-slate-700 dark:text-slate-300 font-extrabold text-xs">{a.projectName}</span>
                    <span className="bg-slate-200/60 dark:bg-slate-800 px-2 py-0.5 rounded-full">Requested: {new Date(a.requestedAt).toLocaleString()}</span>
                  </div>
                  <p className="font-semibold text-slate-800 dark:text-slate-250 leading-tight">
                    Change variance request submitted for BOQ sector <strong className="text-blue-600 dark:text-blue-400">{a.section}</strong> by modified author <strong className="text-slate-900 dark:text-white">{a.requestedBy}</strong>.
                  </p>
                  
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={() => setExpandedApprovalId(expandedApprovalId === a.id ? null : a.id)}
                      className="bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-zinc-200 rounded-xl px-3.5 py-1.5 font-bold text-xs transition flex items-center gap-1.5"
                    >
                      <span>{expandedApprovalId === a.id ? 'Hide Comparison' : 'View Side-by-Side Comparison'}</span>
                      <span className="text-2xs">{expandedApprovalId === a.id ? '▲' : '▼'}</span>
                    </button>
                    <button
                      onClick={() => {
                        if (!currentUserObj) return;
                        const approvedList = pendingApprovals.map(x => x.id === a.id ? { ...x, status: 'approved' as const, approvedBy: currentUserObj.username, approvedAt: new Date().toISOString() } : x);
                        setPendingApprovals(approvedList);
                        safeSetItem('era_appr_v28', JSON.stringify(approvedList));
                        safeSyncApprovals(approvedList).catch(err => {
                          console.warn('Approvals cloud sync failed:', err);
                        });

                        // Apply the changes to the project
                        let updatedProj;
                        if (a.snapshotData && (a.snapshotData as any)._requestDeletion) {
                          alert(`Project deletion request cannot be processed. Project deletion is disabled to prevent project data loss.`);
                          setShowApprovals(false);
                          return;
                        }

                        const projectExists = projects.some(p => p.id === a.projectId);
                        if (!projectExists) {
                          // It is a new project!
                          const newProj = {
                            ...a.snapshotData,
                            lastModifiedBy: a.requestedBy,
                            lastModifiedAt: new Date().toISOString(),
                            lastModifiedSection: 'Approved creation request',
                            approvedBy: currentUserObj.username,
                            approvedAt: new Date().toISOString(),
                            approverRole: currentUserObj.role
                          };
                          updatedProj = [...projects, newProj];
                          setProjects(updatedProj);
                          safeSetItem('era_proj_v28', JSON.stringify(updatedProj));
                          safeSyncProject(newProj).catch(err => {
                            console.warn('Project creation cloud sync fell back to local storage:', err);
                          });
                        } else {
                          // Apply changes to the existing project
                          updatedProj = projects.map(p => {
                            if (p.id === a.projectId) {
                              const merged = {
                                ...p,
                                ...a.snapshotData,
                                lastModifiedBy: a.requestedBy,
                                lastModifiedAt: new Date().toISOString(),
                                lastModifiedSection: `Approved updates: ${a.section}`,
                                approvedBy: currentUserObj.username,
                                approvedAt: new Date().toISOString(),
                                approverRole: currentUserObj.role
                              };
                              const resolvedFirm = (merged.supervisionConsultant && merged.supervisionConsultant.firmName)
                                ? merged.supervisionConsultant.firmName
                                : (merged.consultant || '');
                              if (resolvedFirm) {
                                merged.consultant = resolvedFirm;
                                if (merged.supervisionConsultant) {
                                  merged.supervisionConsultant.firmName = resolvedFirm;
                                }
                              }
                              if (currentProjectId === p.id) {
                                setCurrentProject(merged);
                                setEditConsultant(merged.consultant || merged.supervisionConsultant?.firmName || '');
                              }
                              return merged;
                            }
                            return p;
                          });
                          setProjects(updatedProj);
                          safeSetItem('era_proj_v28', JSON.stringify(updatedProj));

                          // Sync certified variance to Cloud Databases in real-time
                          const targetProj = updatedProj.find(p => p.id === a.projectId);
                          if (targetProj) {
                            safeSyncProject(targetProj).catch(err => {
                              console.warn('Certification update cloud sync fell back to local storage:', err);
                            });
                          }
                        }

                        alert('Contract modifications successfully approved & mapped to live baseline.');
                        setShowApprovals(false);
                      }}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl px-3.5 py-1.5 font-bold text-xs transition shadow-sm"
                    >
                      Certify Variance
                    </button>
                    <button
                      onClick={() => {
                        const rejectedList = pendingApprovals.map(x => x.id === a.id ? { ...x, status: 'rejected' as const } : x);
                        setPendingApprovals(rejectedList);
                        safeSetItem('era_appr_v28', JSON.stringify(rejectedList));
                        safeSyncApprovals(rejectedList).catch(err => {
                          console.warn('Approvals cloud sync failed:', err);
                        });
                        alert('Variance request declined.');
                        setShowApprovals(false);
                      }}
                      className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl px-3.5 py-1.5 font-bold text-xs transition shadow-sm"
                    >
                      Decline
                    </button>
                  </div>

                  {expandedApprovalId === a.id && (
                    <div className="mt-3 bg-white dark:bg-slate-950 p-4 border border-slate-200 dark:border-slate-800 rounded-2xl text-[11px] space-y-4 shadow-inner">
                      {/* View Mode Toggle Header */}
                      <div className="flex justify-between items-center border-b border-slate-150 dark:border-slate-800 pb-2.5 flex-wrap gap-2">
                        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
                          <button
                            onClick={() => setApprovalViewMode('sideBySide')}
                            className={`px-3 py-1 rounded-lg font-bold text-2xs transition ${approvalViewMode === 'sideBySide' ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
                          >
                            ↔️ Side-by-Side Comparison
                          </button>
                          <button
                            onClick={() => setApprovalViewMode('summary')}
                            className={`px-3 py-1 rounded-lg font-bold text-2xs transition ${approvalViewMode === 'summary' ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
                          >
                            📋 Unified Diff Summary
                          </button>
                        </div>
                        <span className="text-[10px] font-medium text-slate-400">
                          Target Section: <strong className="text-slate-600 dark:text-slate-300">{a.section}</strong>
                        </span>
                      </div>

                      {(() => {
                        const originalProject = projects.find(p => p.id === a.projectId);
                        
                        const formatFieldName = (f: string) => {
                          return f
                            .replace(/([A-Z])/g, ' $1')
                            .replace(/^./, str => str.toUpperCase())
                            .replace('Row ', 'ROW ')
                            .replace('Ipc ', 'IPC ')
                            .replace('Kpi ', 'KPI ')
                            .replace('Usd ', 'USD ')
                            .replace('Pmo', 'PMO')
                            .trim();
                        };

                        const formatValDisplay = (field: string, val: any) => {
                          if (val === undefined || val === null) return 'None';
                          if (typeof val === 'boolean') return val ? 'True' : 'False';
                          if (typeof val === 'object') return JSON.stringify(val);
                          
                          if (field === 'origAmount' || field === 'provisionalSum') {
                            return `${val} Million Birr`;
                          } else if (field === 'variation') {
                            return formatAccounting(Number(val) || 0, 'Br.');
                          } else if (field === 'physicalProgress') {
                            return `${val}%`;
                          } else if (field === 'lengthKm') {
                            return `${val} Km`;
                          } else if (field === 'origDays' || field === 'eotDays' || field === 'interimEotDays') {
                            return `${val} Days`;
                          }
                          return String(val);
                        };

                        if (!originalProject) {
                           const snap = a.snapshotData || {};
                           return (
                             <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                               <div className="p-3 bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-900/40 rounded-xl space-y-1.5">
                                 <div className="font-bold text-rose-700 dark:text-rose-400 text-2xs uppercase tracking-wide flex items-center gap-1">
                                   <span className="w-2 h-2 rounded-full bg-rose-500"></span> Current State (Live Baseline)
                                 </div>
                                 <p className="text-slate-500 text-2xs italic">No existing project baseline found in database. This request proposes creating a brand new project record.</p>
                               </div>
                               <div className="p-3 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40 rounded-xl space-y-2">
                                 <div className="font-bold text-emerald-700 dark:text-emerald-400 text-2xs uppercase tracking-wide flex items-center gap-1">
                                   <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Requested Changes (New Project Profile)
                                 </div>
                                 <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-2xs font-medium">
                                   <div><span className="text-slate-400 font-normal">Name:</span> {snap.name || 'N/A'}</div>
                                   <div><span className="text-slate-400 font-normal">Client:</span> {snap.client || 'N/A'}</div>
                                   <div><span className="text-slate-400 font-normal">Contractor:</span> {snap.contractor || 'N/A'}</div>
                                   <div><span className="text-slate-400 font-normal">Consultant:</span> {snap.consultant || 'N/A'}</div>
                                   <div><span className="text-slate-400 font-normal">Start Date:</span> {snap.startDate || 'N/A'}</div>
                                   <div><span className="text-slate-400 font-normal">Length:</span> {snap.lengthKm ? `${snap.lengthKm} Km` : 'N/A'}</div>
                                   <div><span className="text-slate-400 font-normal">Original Days:</span> {snap.origDays ? `${snap.origDays} Days` : 'N/A'}</div>
                                   <div><span className="text-slate-400 font-normal">Original Amount:</span> {snap.origAmount ? `${snap.origAmount} Million Birr` : 'N/A'}</div>
                                   <div><span className="text-slate-400 font-normal">Directorate:</span> {snap.programDirectorate || 'N/A'}</div>
                                   <div><span className="text-slate-400 font-normal">PMO:</span> {snap.pmo || 'N/A'}</div>
                                 </div>
                               </div>
                             </div>
                           );
                        }
                        
                        if (a.snapshotData && (a.snapshotData as any)._requestDeletion) {
                           return (
                             <div className="bg-rose-50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-400 p-3 rounded-xl border border-rose-200/50 dark:border-rose-900/40 font-bold text-center">
                               ⚠️ This is a request to permanently delete the project baseline.
                             </div>
                           );
                        }

                        // Side-by-side rendering logic
                        if (approvalViewMode === 'sideBySide') {
                          const primitiveFields: { key: string; label: string; oldVal: any; newVal: any }[] = [];
                          const arrayFields: { key: string; label: string; oldVal: any[]; newVal: any[] }[] = [];

                          const ignoreKeys = new Set(['_requestDeletion', 'lastModifiedBy', 'lastModifiedAt', 'lastModifiedSection', 'approvedBy', 'approvedAt', 'approverRole', 'id']);
                          const allKeys = new Set([...Object.keys(originalProject), ...Object.keys(a.snapshotData || {})]);

                          allKeys.forEach(k => {
                            if (ignoreKeys.has(k) || k.startsWith('_')) return;
                            const oldV = (originalProject as any)[k];
                            const newV = (a.snapshotData as any)[k];
                            const oldStr = JSON.stringify(oldV);
                            const newStr = JSON.stringify(newV);
                            if (oldStr === newStr) return;

                            if (Array.isArray(oldV) || Array.isArray(newV)) {
                              arrayFields.push({
                                key: k,
                                label: formatFieldName(k),
                                oldVal: Array.isArray(oldV) ? oldV : [],
                                newVal: Array.isArray(newV) ? newV : []
                              });
                            } else {
                              primitiveFields.push({
                                key: k,
                                label: formatFieldName(k),
                                oldVal: oldV,
                                newVal: newV
                              });
                            }
                          });

                          if (!arrayFields.some(f => {
                            const diff = computeArrayDiff(f.key, f.oldVal, f.newVal);
                            return diff.added.length > 0 || diff.removed.length > 0 || diff.modified.length > 0;
                          })) {
                            return <p className="text-slate-500 italic font-bold text-center py-2 text-xs">No material changes detected between Current Baseline and Requested Changes.</p>;
                          }

                          const computeArrayDiff = (field: string, oldArr: any[], newArr: any[]) => {
                            let idKey = 'id';
                            if (field === 'quantities') idKey = 'name';
                            else if (field === 'rowMetrics') idKey = 'name';
                            else if (field === 'monthly') idKey = 'month';
                            else if (field === 'series') idKey = 'code';
                            else if (field === 'payment') idKey = 'item';
                            else if (field === 'annual') idKey = 'year';
                            else if (field === 'bonds') idKey = 'sno';
                            else if (field === 'rowStatus') idKey = 'from';

                            const oldMap = new Map<string, any>();
                            oldArr.forEach(item => {
                              const k = String(item[idKey] || item.id || item.name || item.desc || '');
                              if (k) oldMap.set(k, item);
                            });

                            const newMap = new Map<string, any>();
                            newArr.forEach(item => {
                              const k = String(item[idKey] || item.id || item.name || item.desc || '');
                              if (k) newMap.set(k, item);
                            });

                            const added: any[] = [];
                            const removed: any[] = [];
                            const modified: { itemKey: string; oldItem: any; newItem: any; changes: { prop: string; old: any; new: any }[] }[] = [];

                            newArr.forEach(item => {
                              const k = String(item[idKey] || item.id || item.name || item.desc || '');
                              if (!oldMap.has(k)) {
                                added.push(item);
                              } else {
                                const oldItem = oldMap.get(k);
                                const itemChanges: { prop: string; old: any; new: any }[] = [];
                                const itemKeys = new Set([...Object.keys(oldItem), ...Object.keys(item)]);
                                itemKeys.forEach(p => {
                                  if (p === 'id' || p === idKey) return;
                                  if (JSON.stringify(oldItem[p]) !== JSON.stringify(item[p])) {
                                    itemChanges.push({ prop: formatFieldName(p), old: oldItem[p], new: item[p] });
                                  }
                                });
                                if (itemChanges.length > 0) {
                                  modified.push({ itemKey: k, oldItem, newItem: item, changes: itemChanges });
                                }
                              }
                            });

                            oldArr.forEach(item => {
                              const k = String(item[idKey] || item.id || item.name || item.desc || '');
                              if (!newMap.has(k)) {
                                removed.push(item);
                              }
                            });

                            return { idKey, added, removed, modified };
                          };

                          return (
                            <div className="space-y-4">
                              {/* Side-by-Side Banner Headers */}
                              <div className="grid grid-cols-2 gap-3 text-2xs font-extrabold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 pb-2">
                                <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-1.5 rounded-xl border border-rose-200/60 dark:border-rose-900/50">
                                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
                                  <span>Current State (Live Baseline)</span>
                                </div>
                                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-xl border border-emerald-200/60 dark:border-emerald-900/50">
                                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                                  <span>Requested Changes (Submitted Draft)</span>
                                </div>
                              </div>


                              {/* Array Complex Collections Side-by-Side comparison (Only collections & items with changes) */}
                              {arrayFields.map(f => {
                                const diff = computeArrayDiff(f.key, f.oldVal, f.newVal);
                                if (diff.added.length === 0 && diff.removed.length === 0 && diff.modified.length === 0) {
                                  return null;
                                }

                                const oldChangedItems = f.oldVal.filter(item => {
                                  const label = item[diff.idKey] || item.name || item.desc || item.item || '';
                                  const isRemoved = diff.removed.some(r => String(r[diff.idKey] || r.name || r.desc) === String(label));
                                  const isMod = diff.modified.some(m => String(m.itemKey) === String(label));
                                  return isRemoved || isMod;
                                });

                                const newChangedItems = f.newVal.filter(item => {
                                  const label = item[diff.idKey] || item.name || item.desc || item.item || '';
                                  const isAdded = diff.added.some(aItem => String(aItem[diff.idKey] || aItem.name || aItem.desc) === String(label));
                                  const modObj = diff.modified.find(m => String(m.itemKey) === String(label));
                                  return isAdded || !!modObj;
                                });

                                return (
                                  <div key={f.key} className="space-y-2 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 bg-slate-50/40 dark:bg-slate-900/30">
                                    <div className="flex justify-between items-center text-2xs border-b border-slate-200 dark:border-slate-800 pb-1.5 font-bold">
                                      <span className="text-slate-800 dark:text-slate-200 uppercase tracking-wide">{f.label}</span>
                                      <span className="text-slate-400 font-medium text-[9px]">
                                        {diff.added.length} added • {diff.removed.length} removed • {diff.modified.length} modified
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-2xs">
                                      {/* Left Column: Current Baseline Changed Items */}
                                      <div className="space-y-1.5 bg-white dark:bg-slate-950 p-2.5 rounded-xl border border-rose-100 dark:border-rose-950/40">
                                        <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400 border-b pb-1">
                                          Current State ({oldChangedItems.length} altered items)
                                        </div>
                                        {oldChangedItems.length === 0 ? (
                                          <p className="text-slate-400 italic text-[10px]">No baseline items altered or removed</p>
                                        ) : (
                                          oldChangedItems.map((item, idx) => {
                                            const label = item[diff.idKey] || item.name || item.desc || item.item || `Item #${idx + 1}`;
                                            const isRemoved = diff.removed.some(r => String(r[diff.idKey] || r.name || r.desc) === String(label));
                                            const isMod = diff.modified.some(m => String(m.itemKey) === String(label));
                                            return (
                                              <div key={`old-item-${idx}`} className={`p-2 rounded-lg border text-[10px] space-y-0.5 ${isRemoved ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-900/60 dark:text-rose-300 line-through' : 'bg-amber-50/50 border-amber-200 text-slate-700 dark:bg-amber-950/20 dark:border-amber-900/40 dark:text-slate-300'}`}>
                                                <div className="font-bold flex justify-between">
                                                  <span>{String(label)}</span>
                                                  {isRemoved && <span className="no-underline text-2xs font-extrabold text-rose-600">REMOVED IN DRAFT</span>}
                                                  {isMod && <span className="text-2xs font-bold text-amber-600">MODIFIED IN DRAFT</span>}
                                                </div>
                                                <div className="text-[9px] text-slate-500 font-normal truncate">
                                                  {Object.keys(item).filter(k => k !== 'id' && k !== diff.idKey && typeof item[k] !== 'object').map(k => `${k}: ${item[k]}`).slice(0, 4).join(' • ')}
                                                </div>
                                              </div>
                                            );
                                          })
                                        )}
                                      </div>

                                      {/* Right Column: Requested Changes Items */}
                                      <div className="space-y-1.5 bg-white dark:bg-slate-950 p-2.5 rounded-xl border border-emerald-100 dark:border-emerald-950/40">
                                        <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 border-b pb-1">
                                          Requested Changes ({newChangedItems.length} altered items)
                                        </div>
                                        {newChangedItems.length === 0 ? (
                                          <p className="text-slate-400 italic text-[10px]">No new or modified items in draft</p>
                                        ) : (
                                          newChangedItems.map((item, idx) => {
                                            const label = item[diff.idKey] || item.name || item.desc || item.item || `Item #${idx + 1}`;
                                            const isAdded = diff.added.some(aItem => String(aItem[diff.idKey] || aItem.name || aItem.desc) === String(label));
                                            const modObj = diff.modified.find(m => String(m.itemKey) === String(label));

                                            return (
                                              <div key={`new-item-${idx}`} className={`p-2 rounded-lg border text-[10px] space-y-1 ${isAdded ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-900/60 dark:text-emerald-300' : 'bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-900/50'}`}>
                                                <div className="font-bold flex justify-between items-center">
                                                  <span>{String(label)}</span>
                                                  {isAdded && <span className="bg-emerald-600 text-white text-[9px] px-1.5 py-0.2 rounded font-extrabold">+ ADDED</span>}
                                                  {modObj && <span className="bg-amber-500 text-white text-[9px] px-1.5 py-0.2 rounded font-extrabold">EDITED</span>}
                                                </div>
                                                {modObj && (
                                                  <div className="pl-2 border-l-2 border-amber-400 space-y-0.5 text-[9px]">
                                                    {modObj.changes.map((ch, ci) => (
                                                      <div key={ci} className="flex items-center gap-1 flex-wrap">
                                                        <span className="font-bold text-slate-500">{ch.prop}:</span>
                                                        <span className="line-through text-rose-600">{String(ch.old)}</span>
                                                        <span>➔</span>
                                                        <span className="font-bold text-emerald-600">{String(ch.new)}</span>
                                                      </div>
                                                    ))}
                                                  </div>
                                                )}
                                                {!modObj && (
                                                  <div className="text-[9px] text-slate-500 font-normal truncate">
                                                    {Object.keys(item).filter(k => k !== 'id' && k !== diff.idKey && typeof item[k] !== 'object').map(k => `${k}: ${item[k]}`).slice(0, 4).join(' • ')}
                                                  </div>
                                                )}
                                              </div>
                                            );
                                          })
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        }

                        // Summary Diff view mode fallback
                        const changes: {field: string, old: any, new: any}[] = [];
                        const keys = new Set([...Object.keys(originalProject), ...Object.keys(a.snapshotData || {})]);
                        keys.forEach(k => {
                          if (k.startsWith('_') || k === 'lastModifiedBy' || k === 'lastModifiedAt' || k === 'lastModifiedSection' || k === 'approvedBy' || k === 'approvedAt' || k === 'approverRole' || k === 'id') return;
                          
                          const oldValStr = JSON.stringify((originalProject as any)[k]);
                          const newValStr = JSON.stringify(a.snapshotData[k]);
                          
                          if (oldValStr !== newValStr) {
                             changes.push({ field: k, old: (originalProject as any)[k], new: a.snapshotData[k] });
                          }
                        });
                        
                        if (changes.length === 0) {
                          return <p className="text-slate-500 italic font-bold">No material changes detected.</p>;
                        }

                        const renderHumanReadableDiff = (field: string, oldVal: any, newVal: any) => {
                          const displayName = formatFieldName(field);

                          // Primitive values comparison
                          if (typeof oldVal !== 'object' && typeof newVal !== 'object') {
                            const oldDisplay = formatValDisplay(field, oldVal);
                            const newDisplay = formatValDisplay(field, newVal);

                            return (
                              <div className="flex flex-col gap-1 p-2 bg-slate-50 dark:bg-slate-900/40 rounded-xl border border-slate-100 dark:border-slate-800/80">
                                <span className="font-extrabold text-slate-700 dark:text-slate-350 text-[10px]">{displayName}</span>
                                <div className="flex items-center gap-1.5 flex-wrap text-2xs font-medium">
                                  <span className="text-rose-600 bg-rose-50 dark:bg-rose-950/30 px-1.5 py-0.5 rounded border border-rose-200/50 line-through">{oldDisplay}</span>
                                  <span className="text-slate-400">➔</span>
                                  <span className="text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 px-1.5 py-0.5 rounded border border-emerald-200/50 font-bold">{newDisplay}</span>
                                </div>
                              </div>
                            );
                          }

                          return (
                            <div className="p-2.5 bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-slate-150 dark:border-slate-800 space-y-1">
                              <div className="font-bold text-slate-700 dark:text-slate-300 text-[10px] uppercase tracking-wide border-b border-slate-200 dark:border-slate-800 pb-1">
                                {displayName} (Updated Collection Data)
                              </div>
                              <div className="text-2xs font-medium text-slate-500">
                                Detailed sector array modified. Switch to <strong>Side-by-Side Comparison</strong> tab above for dual-column item breakdown.
                              </div>
                            </div>
                          );
                        };

                        return (
                          <div className="space-y-3">
                            <div className="font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide text-2xs">Changes summary:</div>
                            {changes.map((c, i) => {
                              const rendered = renderHumanReadableDiff(c.field, c.old, c.new);
                              return rendered ? <div key={i}>{rendered}</div> : null;
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              ))}

              {currentProjectPendingApprovals.length === 0 && (
                <div className="text-center py-10 text-slate-400 font-medium text-xs space-y-2">
                  <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto opacity-70" />
                  <p className="font-bold text-slate-700 dark:text-slate-300">No Pending Approval Requests for {currentProject.name}</p>
                  <p className="text-slate-400 text-[11px]">All submitted drafts and interim variance requests for this project have been reviewed.</p>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}

      {/* Real-Time Immediate New User Registration Approval Pop-Up Modal */}
      <AnimatePresence>
        {(isMasterAdmin || currentUserObj?.role === 'directorate_admin' || currentUserObj?.role === 'pmo_admin') && pendingUserPopups.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[9999] flex items-center justify-center p-4 overflow-y-auto"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white dark:bg-slate-850 border-2 border-amber-500/80 rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden relative space-y-0"
            >
              {/* Animated Header */}
              <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 p-5 text-white flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center border border-white/30 text-white shrink-0 animate-bounce">
                    <UserPlus className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest bg-black/20 px-2 py-0.5 rounded-full border border-white/20 inline-block mb-0.5">
                      {pendingUserPopups[0]?.lastSignInApprovalRequestedAt 
                        ? '🔔 URGENT SIGN-IN APPROVAL REQUEST' 
                        : '🔔 REAL-TIME CREDENTIALS APPROVAL REQUEST'}
                    </span>
                    <h3 className="text-base font-black tracking-tight leading-none">
                      {pendingUserPopups[0]?.lastSignInApprovalRequestedAt
                        ? 'User Attempting to Sign In — Immediate Approval Required!'
                        : 'New User Registration Received!'}
                    </h3>
                  </div>
                </div>
                <span className="bg-white text-amber-700 text-xs font-black px-2.5 py-1 rounded-full border shadow-xs">
                  {pendingUserPopups.length} Pending
                </span>
              </div>

              {/* Modal Body */}
              {(() => {
                const activePending = pendingUserPopups[0];
                if (!activePending) return null;

                const isDir = currentUserObj?.role === 'directorate_admin';
                const isPmo = currentUserObj?.role === 'pmo_admin';

                const visiblePopupProjects = projects.filter(proj => {
                  if (isDir) {
                    return (proj.programDirectorate || 'Southern') === currentUserObj?.assignedDirectorate;
                  }
                  if (isPmo) {
                    return (proj.pmo || '') === currentUserObj?.assignedPmo;
                  }
                  return true;
                });

                return (
                  <div className="p-6 space-y-5">
                    {/* Urgent Sign-in Banner for Real-time sign in requests */}
                    {activePending.lastSignInApprovalRequestedAt && (
                      <div className="bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-amber-500/15 border-2 border-amber-500/50 dark:border-amber-500/40 rounded-2xl p-3.5 flex items-start gap-3 shadow-xs animate-in fade-in">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-rose-500 text-white flex items-center justify-center shrink-0 shadow-sm animate-pulse">
                          <Zap className="w-5 h-5 text-white" />
                        </div>
                        <div className="space-y-1 text-xs text-slate-800 dark:text-slate-100 flex-1">
                          <div className="flex items-center justify-between flex-wrap gap-1">
                            <span className="font-black text-amber-900 dark:text-amber-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                              ⚡ Urgent Real-Time Sign-In Request
                            </span>
                            <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-900">
                              Active at login screen
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                            This user is actively at the sign-in screen waiting for immediate authorization. Authorizing below activates the account across all devices in real-time.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Submitted Applicant Credentials Card */}
                    <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                          <UserCheck className="w-3.5 h-3.5 text-amber-500" />
                          Applicant Credentials & Identity
                        </span>
                        <div className="flex items-center gap-1.5">
                          {activePending.lastSignInApprovalRequestedAt && (
                            <span className="bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 font-black text-[10px] px-2 py-0.5 rounded-full border border-rose-300 dark:border-rose-700 animate-pulse">
                              ⚡ Sign-In Attempting Now
                            </span>
                          )}
                          <span className="bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-extrabold text-[10px] px-2.5 py-0.5 rounded-full border border-amber-300 dark:border-amber-700 animate-pulse">
                            Awaiting Admin Approval
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-150 dark:border-slate-750">
                          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Full Name</span>
                          <span className="font-black text-slate-900 dark:text-white text-sm">
                            {activePending.fullName || activePending.username}
                          </span>
                        </div>

                        <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-150 dark:border-slate-750">
                          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Username</span>
                          <span className="font-mono font-black text-slate-800 dark:text-slate-100 text-sm">
                            @{activePending.username}
                          </span>
                        </div>

                        <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-150 dark:border-slate-750">
                          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Official Email</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200 text-xs truncate block" title={activePending.email}>
                            {activePending.email || 'Not specified'}
                          </span>
                        </div>

                        <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-150 dark:border-slate-750">
                          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Phone Number</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200 text-xs">
                            {activePending.phone || 'Not specified'}
                          </span>
                        </div>

                        <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-150 dark:border-slate-750">
                          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Requested Directorate</span>
                          <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                            {activePending.assignedDirectorate || 'Southern'}
                          </span>
                        </div>

                        <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-150 dark:border-slate-750">
                          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Requested PMO</span>
                          <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                            {activePending.assignedPmo || 'PMO 1'}
                          </span>
                        </div>

                        {(activePending.requestLocation || activePending.requestDeviceInfo) && (
                          <div className="sm:col-span-2 bg-amber-50/70 dark:bg-amber-950/30 p-2.5 rounded-xl border border-amber-200/80 dark:border-amber-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            {activePending.requestLocation && (
                              <div className="flex items-center gap-2">
                                <div className="p-1 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 shrink-0">
                                  <MapPin className="w-3.5 h-3.5" />
                                </div>
                                <div className="truncate">
                                  <span className="text-[9px] font-bold text-amber-800/80 dark:text-amber-400 uppercase tracking-wider block">Origin / Location</span>
                                  <span className="font-semibold text-slate-800 dark:text-slate-200 text-[11px] truncate block" title={activePending.requestLocation}>
                                    {activePending.requestLocation}
                                  </span>
                                </div>
                              </div>
                            )}
                            {activePending.requestDeviceInfo && (
                              <div className="flex items-center gap-2">
                                <div className="p-1 rounded-lg bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 shrink-0">
                                  <Laptop className="w-3.5 h-3.5" />
                                </div>
                                <div className="truncate">
                                  <span className="text-[9px] font-bold text-blue-800/80 dark:text-blue-400 uppercase tracking-wider block">Client Device & Browser</span>
                                  <span className="font-semibold text-slate-800 dark:text-slate-200 text-[11px] truncate block" title={activePending.requestDeviceInfo}>
                                    {activePending.requestDeviceInfo}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500 pt-1 flex-wrap gap-2">
                        <span>Requested Role: <strong className="capitalize text-slate-700 dark:text-slate-300">{activePending.role || 'editor'}</strong></span>
                        {activePending.lastSignInApprovalRequestedAt ? (
                          <span className="text-amber-700 dark:text-amber-300 font-bold">
                            ⚡ Sign-in requested: {new Date(activePending.lastSignInApprovalRequestedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </span>
                        ) : activePending.registeredAt ? (
                          <span>Submitted: {new Date(activePending.registeredAt).toLocaleString()}</span>
                        ) : null}
                      </div>
                    </div>

                    {/* Access Provisioning Selectors */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[10px] font-bold text-slate-700 dark:text-slate-300 block uppercase tracking-wider mb-1">
                          Assign System Role:
                        </label>
                        <select
                          id={`popup-role-${activePending.username}`}
                          defaultValue={activePending.role || 'editor'}
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-amber-500"
                        >
                          <option value="era_approver">🏛️ ERA Approver</option>
                          <option value="era_editor">✏️ ERA Editor</option>
                          <option value="consultant_approver">👔 Consultant Approver</option>
                          <option value="consultant_editor">📝 Consultant Editor</option>
                          <option value="contractor_editor">🚜 Contractor Editor (Submittal Log Only)</option>
                          <option value="editor">✏️ Standard Editor</option>
                          <option value="viewer">👁️ Viewer</option>
                          <option value="approver">🛡️ Standard Approver</option>
                          {isDir && (
                            <option value="pmo_admin">PMO Admin</option>
                          )}
                          {!isDir && !isPmo && (
                            <>
                              <option value="directorate_admin">Directorate Admin</option>
                              <option value="pmo_admin">PMO Admin</option>
                              <option value="ict_user_admin">🛡️ ICT User Admin (Unlock & User Access Only)</option>
                              <option value="admin">⭐ Master Admin</option>
                            </>
                          )}
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-700 dark:text-slate-300 block uppercase tracking-wider mb-1">
                          Assigned Directorate:
                        </label>
                        <select
                          id={`popup-dir-${activePending.username}`}
                          defaultValue={activePending.assignedDirectorate || 'Southern'}
                          disabled={isDir || isPmo}
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-amber-500 disabled:opacity-60"
                        >
                          {programDirectorates.map((d, dIdx) => (
                            <option key={`popup-dir-${d}-${dIdx}`} value={d}>{d}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-700 dark:text-slate-300 block uppercase tracking-wider mb-1">
                          Assigned PMO:
                        </label>
                        <select
                          id={`popup-pmo-${activePending.username}`}
                          defaultValue={activePending.assignedPmo || 'PMO 1'}
                          disabled={isPmo}
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-amber-500 disabled:opacity-60"
                        >
                          {pmos.map((p, pIdx) => (
                            <option key={`popup-pmo-${p}-${pIdx}`} value={p}>{p}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Contracts Checklist */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                          Assign Accessible Contracts ({visiblePopupProjects.length}):
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const checkboxes = document.querySelectorAll(`input[data-project-id]`) as NodeListOf<HTMLInputElement>;
                              checkboxes.forEach(cb => { cb.checked = true; });
                            }}
                            className="text-[9px] font-black text-blue-600 hover:underline cursor-pointer uppercase"
                          >
                            Select All
                          </button>
                          <span className="text-slate-300">|</span>
                          <button
                            type="button"
                            onClick={() => {
                              const checkboxes = document.querySelectorAll(`input[data-project-id]`) as NodeListOf<HTMLInputElement>;
                              checkboxes.forEach(cb => { cb.checked = false; });
                            }}
                            className="text-[9px] font-black text-slate-500 hover:underline cursor-pointer uppercase"
                          >
                            Deselect All
                          </button>
                        </div>
                      </div>
                      <div className="max-h-36 overflow-y-auto border border-slate-200 dark:border-slate-700/80 rounded-2xl p-2.5 bg-slate-50/50 dark:bg-slate-900/50 space-y-1">
                        <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 pb-1 border-b border-slate-200 dark:border-slate-800">
                          ✓ All contracts accessible automatically for Admin role
                        </div>
                        {visiblePopupProjects.map((proj, pIdx) => (
                          <label key={`popup-proj-${proj.id}-${pIdx}`} className="flex items-center gap-2 text-xs font-semibold p-1.5 hover:bg-white dark:hover:bg-slate-800 rounded-lg cursor-pointer transition">
                            <input
                              type="checkbox"
                              defaultChecked={true}
                              data-project-id={proj.id}
                              className="rounded border-slate-300 text-amber-500 focus:ring-amber-500 accent-amber-500"
                            />
                            <span className="truncate text-slate-800 dark:text-slate-200 font-bold">{proj.name}</span>
                            <span className="text-[9px] text-slate-400 ml-auto font-mono">({proj.id})</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          const roleSelect = document.getElementById(`popup-role-${activePending.username}`) as HTMLSelectElement;
                          const dirSelect = document.getElementById(`popup-dir-${activePending.username}`) as HTMLSelectElement;
                          const pmoSelect = document.getElementById(`popup-pmo-${activePending.username}`) as HTMLSelectElement;

                          const selectedRole = roleSelect ? roleSelect.value : (activePending.role || 'editor');
                          const selectedDir = dirSelect ? dirSelect.value : activePending.assignedDirectorate;
                          const selectedPmo = pmoSelect ? pmoSelect.value : activePending.assignedPmo;
                          
                          const checkboxes = document.querySelectorAll(`input[data-project-id]`) as NodeListOf<HTMLInputElement>;
                          const checkedProjectIds: string[] = [];
                          checkboxes.forEach(cb => {
                            const pid = cb.getAttribute('data-project-id');
                            if (cb.checked && pid) checkedProjectIds.push(pid);
                          });

                          handleApproveUserPopup(activePending, selectedRole, checkedProjectIds, selectedDir, selectedPmo);
                        }}
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black py-3 rounded-2xl text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/20 transition cursor-pointer flex items-center justify-center gap-2"
                      >
                        <CheckCircle className="w-4 h-4" />
                        Approve & Activate Credentials
                      </button>

                      <button
                        type="button"
                        onClick={() => handleConfigureUserPopup(activePending)}
                        className="w-full bg-blue-600 hover:bg-blue-700 text-white font-black py-3 rounded-2xl text-xs uppercase tracking-wider shadow-md transition cursor-pointer flex items-center justify-center gap-2"
                      >
                        <Settings className="w-4 h-4" />
                        Configure in Full Admin
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRejectUserPopup(activePending)}
                        className="w-full bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-extrabold py-2.5 rounded-2xl text-xs uppercase transition border border-rose-200 dark:border-rose-900/40 cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Reject Request
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDismissUserPopup(activePending)}
                        className="w-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-extrabold py-2.5 rounded-2xl text-xs uppercase transition cursor-pointer text-center"
                      >
                        Dismiss / Later
                      </button>
                    </div>
                  </div>
                );
              })()}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Interactive User Guide Manual Modal */}
      <UserGuideManualModal 
        isOpen={isUserGuideOpen}
        onClose={() => setIsUserGuideOpen(false)}
      />

      {/* Interactive Theme, Colors & Background Customizer Modal */}
      <ThemeCustomizerModal
        isOpen={isThemeCustomizerOpen}
        onClose={() => setIsThemeCustomizerOpen(false)}
        themeSettings={themeSettings}
        onUpdateTheme={handleUpdateTheme}
        onResetTheme={handleResetTheme}
      />

      {/* DLP Detail & Defect Logging Modal in Dossier context (Completed projects only) */}
      {currentProject && (currentProject.status === 'Completed' || currentProject.status === 'Completed and Closed') && (
        <DlpDefectModal
          isOpen={isDlpDefectModalOpenDossier}
          onClose={() => {
            setIsDlpDefectModalOpenDossier(false);
            setDlpModalInitialTabDossier('list');
          }}
          project={currentProject}
          currentUserObj={currentUserObj}
          onUpdateProject={handleProjectUpdate}
          onUpdateProjectStatus={(id, st) => handleUpdateProjectStatus(id, st)}
          initialTab={dlpModalInitialTabDossier}
        />
      )}

      {/* Global Saved on Database Pop-up Modal */}
      <DatabaseSavedPopupModal
        isOpen={dbSavedPopup.isOpen}
        onClose={() => setDbSavedPopup(prev => ({ ...prev, isOpen: false }))}
        title={dbSavedPopup.title}
        message={dbSavedPopup.message}
        details={dbSavedPopup.details}
        timestamp={dbSavedPopup.timestamp}
      />

      {/* Real-time AI Road Engineer & FIDIC Contract Assistant Chat */}
      {currentProject && currentUserObj && currentPage !== 'login' && (
        <AiAssistantChat
          project={currentProject}
          currentUserObj={currentUserObj}
          onProjectUpdate={handleProjectUpdate}
        />
      )}

    </div>
  );
}
