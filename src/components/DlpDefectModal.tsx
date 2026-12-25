import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { jsPDF } from 'jspdf';
import { 
  Timer, 
  ShieldCheck, 
  ShieldAlert, 
  AlertTriangle, 
  AlertCircle, 
  Plus, 
  CheckCircle2, 
  X, 
  Calendar, 
  MapPin, 
  User as UserIcon, 
  Clock, 
  Trash2, 
  Camera, 
  FileText, 
  Settings, 
  Check, 
  Filter, 
  Search,
  Building,
  Wrench,
  Sparkles,
  Download,
  Edit,
  Eye,
  ChevronDown,
  ChevronUp,
  DollarSign,
  Layers,
  Compass,
  CheckSquare,
  ArrowRight,
  ExternalLink,
  HelpCircle,
  Maximize2,
  Copy,
  Navigation,
  RotateCcw,
  ChevronsUpDown,
  ArrowUpDown
} from 'lucide-react';
import { Project, DlpDefect, User, ProjectLifecycleStatus } from '../types';
import { getProjectDlpInfo } from '../lib/dlpUtils';
import { formatDateStr, formatShortDateStr, parseLocalDate, addDaysToDate } from '../lib/dateUtils';
import { drawEraLogo, drawSafeTable, drawUniversalSignatureBlock, STRICT_1_INCH_MARGIN } from '../lib/pdfReportEngine';

interface DlpDefectModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: Project;
  currentUserObj?: User | null;
  onUpdateProject?: (fields: Partial<Project>, sectionName: string) => void;
  onUpdateProjectStatus?: (id: string, status: ProjectLifecycleStatus) => void;
  initialTab?: 'list' | 'add' | 'edit' | 'settings';
  initialDefectId?: string | null;
}

export const DEFECT_CATEGORIES = [
  'Pavement / Asphalt Distress',
  'Drainage & Culverts',
  'Bridges & Structural Elements',
  'Earthworks & Slope Stability',
  'Road Furniture & Traffic Signs',
  'Safety Barriers & Guardrails',
  'Road Markings & Delineators',
  'Shoulder & Kerbs',
  'Environmental & Erosion',
  'Other Site Distresses'
] as const;

export const DEFECT_ROOT_CAUSES = [
  'Workmanship / Construction Defect',
  'Material Quality / Aggregate Deficiency',
  'Heavy Axle Load / Traffic Overload',
  'Drainage / Water Infiltration',
  'Thermal / Shrinkage Cracking',
  'Subgrade Settlement / Slope Movement',
  'Third-Party / Vehicle Impact Damage',
  'Environmental / Severe Weather Event',
  'Normal Wear & Tear',
  'Under Detailed Technical Investigation'
] as const;

export const CARRIAGEWAY_LANE_SIDES = [
  'Left Lane (LHS Carriageway)',
  'Right Lane (RHS Carriageway)',
  'Both Carriageways / Full Width',
  'Median / Central Reserve',
  'Left Outer Shoulder',
  'Right Outer Shoulder',
  'Side Drain / Off-Carriageway',
  'Structure / Bridge Deck',
  'Not Applicable'
] as const;

export const INSPECTION_METHODS = [
  'Visual Site Walkover Inspection',
  'Roughness / IRI Laser Profiling',
  'Core Sampling & Laboratory Testing',
  'Joint Consultant-Contractor Inspection',
  'Routine DLP Surveillance Patrol',
  'Drone / Aerial Photographic Survey',
  'Stakeholder / Road User Feedback'
] as const;

export const COMMON_ROAD_COMPONENTS = [
  'Asphalt Concrete Wearing Course',
  'Bituminous Base Course',
  'Granular Subbase / Roadbed',
  'Pipe Culvert & Wingwall',
  'Box Culvert Structure',
  'Bridge Deck & Expansion Joint',
  'Bridge Pier / Abutment / Bearing',
  'Lined Side Drain / Ditch',
  'W-Beam Guardrail & Posts',
  'Retaining Wall / Gabion Protection',
  'Cut / Fill Embankment Slope',
  'Traffic Signs & Overhead Gantry',
  'Thermoplastic Road Markings',
  'Road Shoulder & Kerbstone'
] as const;

export const QUANTITY_UNIT_CHIPS = ['m²', 'm³', 'lin. m', 'units', 'mm depth'] as const;

async function compressImageToDataUrl(file: File, maxWidth = 1000, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file format.'));
      img.onload = () => {
        try {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const targetW = Math.max(1, Math.round(img.width * scale));
          const targetH = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(reader.result as string);
            return;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed);
        } catch {
          resolve(reader.result as string);
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export default function DlpDefectModal({
  isOpen,
  onClose,
  project,
  currentUserObj,
  onUpdateProject,
  onUpdateProjectStatus,
  initialTab,
  initialDefectId
}: DlpDefectModalProps) {
  const isAuthorizedAuditAdmin = 
    currentUserObj?.role === 'master_admin' || 
    currentUserObj?.role === 'admin' || 
    currentUserObj?.role === 'directorate_admin' || 
    currentUserObj?.role === 'cpm_admin';

  // Real-time ticking automated countdown state (updates every second)
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  const dlpInfo = getProjectDlpInfo(project, now);
  const defectsList: DlpDefect[] = project.dlpDefects || [];

  // Active view tab: 'list' | 'add' | 'edit' | 'settings'
  const [activeTab, setActiveTab] = useState<'list' | 'add' | 'edit' | 'settings'>('list');

  // Filter, Sort & Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'All' | 'Critical' | 'High' | 'Medium' | 'Low'>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Open' | 'Under Rectification' | 'Rectified' | 'Closed' | 'RectifiedOrClosed'>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'severity' | 'deadline' | 'cost' | 'station'>('newest');
  const [expandedDefectIds, setExpandedDefectIds] = useState<Record<string, boolean>>({});
  const [copiedGpsId, setCopiedGpsId] = useState<string | null>(null);

  // Editing state
  const [editingDefectId, setEditingDefectId] = useState<string | null>(null);

  // Form State (used for both Add and Edit)
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formSeverity, setFormSeverity] = useState<'Low' | 'Medium' | 'High' | 'Critical'>('Medium');
  const [formStatus, setFormStatus] = useState<'Open' | 'Under Rectification' | 'Rectified' | 'Closed'>('Open');
  const [formCategory, setFormCategory] = useState<string>('Pavement / Asphalt Distress');
  const [formRootCause, setFormRootCause] = useState<string>('Workmanship / Construction Defect');
  const [formLocation, setFormLocation] = useState('');
  const [formGps, setFormGps] = useState('');
  const [formLaneSide, setFormLaneSide] = useState<string>('Right Lane (RHS Carriageway)');
  const [formComponent, setFormComponent] = useState('');
  const [formQuantity, setFormQuantity] = useState('');
  const [formCostEtb, setFormCostEtb] = useState<number | ''>('');
  const [formReporter, setFormReporter] = useState(
    currentUserObj?.fullName || currentUserObj?.username || 'Resident Engineer Inspector'
  );
  const [formTimestamp, setFormTimestamp] = useState(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });
  const [formInspectionMethod, setFormInspectionMethod] = useState<string>('Visual Site Walkover Inspection');
  const [formContractorRep, setFormContractorRep] = useState(project.contractor || '');
  const [formDeadline, setFormDeadline] = useState('');
  const [formRemedialAction, setFormRemedialAction] = useState('');
  const [formRemarks, setFormRemarks] = useState('');
  const [formPhotoUrl, setFormPhotoUrl] = useState('');
  const [formAfterPhotoUrl, setFormAfterPhotoUrl] = useState('');
  const [formRectifiedAt, setFormRectifiedAt] = useState('');
  const [formRectifiedBy, setFormRectifiedBy] = useState('');
  const [formClosureRemarks, setFormClosureRemarks] = useState('');
  const [formClosureSignOffBy, setFormClosureSignOffBy] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);

  // Photo modal preview (supports Before, After, and Side-by-Side Compare)
  const [previewPhoto, setPreviewPhoto] = useState<{
    title?: string;
    beforeUrl?: string;
    afterUrl?: string;
    mode: 'before' | 'after' | 'compare';
  } | null>(null);

  // DLP Settings Form State inside Modal
  const [editDlpStartDate, setEditDlpStartDate] = useState(project.dlpStartDate || project.completionDate || '');
  const [editDlpDays, setEditDlpDays] = useState(project.dlpDays !== undefined ? project.dlpDays : 365);
  const [markLifecycleCompleted, setMarkLifecycleCompleted] = useState(false);

  const draftStorageKey = `era_dlp_draft_${project.id}`;

  // Keyboard Escape handler (closes photo zoom first, then modal)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewPhoto) {
          setPreviewPhoto(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, previewPhoto, onClose]);

  // Autosave lightweight form draft when in 'add' mode
  useEffect(() => {
    if (!isOpen || activeTab !== 'add' || editingDefectId) return;
    const hasContent = Boolean(
      formTitle.trim() || formDesc.trim() || formLocation.trim() || formGps.trim() || formComponent.trim() || formQuantity.trim() || formRemedialAction.trim() || formRemarks.trim()
    );
    if (!hasContent) return;
    try {
      localStorage.setItem(
        draftStorageKey,
        JSON.stringify({
          title: formTitle,
          description: formDesc,
          severity: formSeverity,
          status: formStatus,
          category: formCategory,
          rootCause: formRootCause,
          locationStation: formLocation,
          gpsCoordinates: formGps,
          laneSide: formLaneSide,
          componentAffected: formComponent,
          estimatedQuantity: formQuantity,
          estimatedRectificationCostEtb: formCostEtb,
          reportedBy: formReporter,
          inspectionMethod: formInspectionMethod,
          assignedContractorRep: formContractorRep,
          targetRectificationDate: formDeadline,
          rectificationMethod: formRemedialAction,
          remarks: formRemarks
        })
      );
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [
    isOpen,
    activeTab,
    editingDefectId,
    draftStorageKey,
    formTitle,
    formDesc,
    formSeverity,
    formStatus,
    formCategory,
    formRootCause,
    formLocation,
    formGps,
    formLaneSide,
    formComponent,
    formQuantity,
    formCostEtb,
    formReporter,
    formInspectionMethod,
    formContractorRep,
    formDeadline,
    formRemedialAction,
    formRemarks
  ]);

  // Sync edit states when project changes
  useEffect(() => {
    setEditDlpStartDate(project.dlpStartDate || project.completionDate || '');
    setEditDlpDays(project.dlpDays !== undefined ? project.dlpDays : 365);
    if (!editingDefectId) {
      setFormReporter(currentUserObj?.fullName || currentUserObj?.username || 'Resident Engineer Inspector');
      setFormContractorRep(prev => prev || project.contractor || '');
    }
  }, [project, currentUserObj, editingDefectId]);

  const tryRestoreDraft = (): boolean => {
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (!raw) return false;
      const draft = JSON.parse(raw);
      if (!draft || typeof draft !== 'object') return false;
      setFormTitle(draft.title || '');
      setFormDesc(draft.description || '');
      if (draft.severity) setFormSeverity(draft.severity);
      if (draft.status) setFormStatus(draft.status);
      if (draft.category) setFormCategory(draft.category);
      if (draft.rootCause) setFormRootCause(draft.rootCause);
      setFormLocation(draft.locationStation || '');
      setFormGps(draft.gpsCoordinates || '');
      if (draft.laneSide) setFormLaneSide(draft.laneSide);
      setFormComponent(draft.componentAffected || '');
      setFormQuantity(draft.estimatedQuantity || '');
      setFormCostEtb(draft.estimatedRectificationCostEtb !== undefined ? draft.estimatedRectificationCostEtb : '');
      if (draft.reportedBy) setFormReporter(draft.reportedBy);
      if (draft.inspectionMethod) setFormInspectionMethod(draft.inspectionMethod);
      if (draft.assignedContractorRep !== undefined) setFormContractorRep(draft.assignedContractorRep);
      setFormDeadline(draft.targetRectificationDate || '');
      setFormRemedialAction(draft.rectificationMethod || '');
      setFormRemarks(draft.remarks || '');
      setHasRestoredDraft(true);
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (initialDefectId) {
      const target = defectsList.find(d => d.id === initialDefectId);
      if (target) {
        handleStartEdit(target);
        return;
      }
    }
    if (initialTab === 'add') {
      resetForm(false);
      tryRestoreDraft();
      setActiveTab('add');
    } else if (initialTab === 'settings') {
      setActiveTab('settings');
    } else if (initialTab === 'list') {
      setActiveTab('list');
    }
  }, [isOpen, initialTab, initialDefectId]);

  if (!isOpen) return null;

  // Toggle expanded defect card
  const toggleExpand = (id: string) => {
    setExpandedDefectIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  // Reset form to blank / defaults
  const resetForm = (clearSavedDraft = false) => {
    setEditingDefectId(null);
    setFormTitle('');
    setFormDesc('');
    setFormSeverity('Medium');
    setFormStatus('Open');
    setFormCategory('Pavement / Asphalt Distress');
    setFormRootCause('Workmanship / Construction Defect');
    setFormLocation('');
    setFormGps('');
    setFormLaneSide('Right Lane (RHS Carriageway)');
    setFormComponent('');
    setFormQuantity('');
    setFormCostEtb('');
    setFormReporter(currentUserObj?.fullName || currentUserObj?.username || 'Resident Engineer Inspector');
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    setFormTimestamp(d.toISOString().slice(0, 16));
    setFormInspectionMethod('Visual Site Walkover Inspection');
    setFormContractorRep(project.contractor || '');
    setFormDeadline('');
    setFormRemedialAction('');
    setFormRemarks('');
    setFormPhotoUrl('');
    setFormAfterPhotoUrl('');
    setFormRectifiedAt('');
    setFormRectifiedBy('');
    setFormClosureRemarks('');
    setFormClosureSignOffBy('');
    setFormSuccess(null);
    setGeoError(null);
    setPhotoError(null);
    setHasRestoredDraft(false);
    if (clearSavedDraft) {
      try {
        localStorage.removeItem(draftStorageKey);
      } catch {}
    }
  };

  // Start adding a new defect (restores draft if available)
  const handleOpenAdd = () => {
    resetForm(false);
    tryRestoreDraft();
    setActiveTab('add');
  };

  // Duplicate an existing defect's corridor/category/contractor settings into a fresh Add form
  const handleDuplicateDefect = (defect: DlpDefect) => {
    resetForm(true);
    setFormTitle(defect.title ? `${defect.title} (Next Section)` : '');
    setFormDesc(defect.description || '');
    setFormSeverity(defect.severity || 'Medium');
    setFormStatus('Open');
    setFormCategory(defect.category || 'Pavement / Asphalt Distress');
    setFormRootCause(defect.rootCause || 'Workmanship / Construction Defect');
    setFormLaneSide(defect.laneSide || 'Right Lane (RHS Carriageway)');
    setFormComponent(defect.componentAffected || '');
    setFormContractorRep(defect.assignedContractorRep || project.contractor || '');
    setFormInspectionMethod(defect.inspectionMethod || 'Visual Site Walkover Inspection');
    setFormRemedialAction(defect.rectificationMethod || '');
    setFormDeadline(defect.targetRectificationDate || '');
    setActiveTab('add');
  };

  // Start editing an existing defect
  const handleStartEdit = (defect: DlpDefect) => {
    setEditingDefectId(defect.id);
    setFormTitle(defect.title || '');
    setFormDesc(defect.description || '');
    setFormSeverity(defect.severity || 'Medium');
    setFormStatus(defect.status || 'Open');
    setFormCategory(defect.category || 'Pavement / Asphalt Distress');
    setFormRootCause(defect.rootCause || 'Workmanship / Construction Defect');
    setFormLocation(defect.locationStation || '');
    setFormGps(defect.gpsCoordinates || '');
    setFormLaneSide(defect.laneSide || 'Right Lane (RHS Carriageway)');
    setFormComponent(defect.componentAffected || '');
    setFormQuantity(defect.estimatedQuantity || '');
    setFormCostEtb(defect.estimatedRectificationCostEtb !== undefined ? defect.estimatedRectificationCostEtb : '');
    setFormReporter(defect.reportedBy || (currentUserObj?.fullName || currentUserObj?.username || 'RE Inspector'));
    
    // Format timestamp for datetime-local
    if (defect.reportedAt) {
      try {
        const d = new Date(defect.reportedAt);
        d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
        setFormTimestamp(d.toISOString().slice(0, 16));
      } catch {
        setFormTimestamp('');
      }
    } else {
      setFormTimestamp('');
    }

    setFormInspectionMethod(defect.inspectionMethod || 'Visual Site Walkover Inspection');
    setFormContractorRep(defect.assignedContractorRep || project.contractor || '');
    setFormDeadline(defect.targetRectificationDate || '');
    setFormRemedialAction(defect.rectificationMethod || '');
    setFormRemarks(defect.remarks || '');
    setFormPhotoUrl(defect.photoUrl || '');
    setFormAfterPhotoUrl(defect.afterPhotoUrl || '');
    setFormRectifiedAt(defect.rectifiedAt ? defect.rectifiedAt.slice(0, 10) : '');
    setFormRectifiedBy(defect.rectifiedBy || '');
    setFormClosureRemarks(defect.closureRemarks || '');
    setFormClosureSignOffBy(defect.closureSignOffBy || '');
    setFormSuccess(null);
    setActiveTab('edit');
  };

  // Handle Compressed Photo File Upload (prevents exceeding Firestore 1MB doc limit)
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>, isAfter = false) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please choose a valid image file (JPG, PNG, WebP).');
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file, 1000, 0.72);
      if (isAfter) {
        setFormAfterPhotoUrl(compressed);
      } else {
        setFormPhotoUrl(compressed);
      }
    } catch {
      setPhotoError('Unable to process the selected image. Please try another photo.');
    }
  };

  // Capture Current GPS Coordinates from browser Geolocation API
  const handleCaptureGps = () => {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Browser geolocation is unavailable on this device.');
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        setFormGps(`${lat}, ${lng}`);
        setGeoLoading(false);
      },
      (err) => {
        setGeoError(err.code === 1 ? 'Location permission denied.' : 'Could not acquire GPS fix.');
        setGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Set relative target rectification deadline (+7d, +14d, +30d)
  const applyDeadlineOffset = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    setFormDeadline(d.toISOString().slice(0, 10));
  };

  // Preset defect quick templates
  const applyPreset = (presetName: string) => {
    if (presetName === 'rutting') {
      setFormTitle('Pavement Wheel-path Rutting & Depressions');
      setFormDesc('Severe longitudinal wheel-track rutting observed with rut depth > 20mm causing localized water ponding and surface irregularity.');
      setFormCategory('Pavement / Asphalt Distress');
      setFormRootCause('Heavy Axle Load / Traffic Overload');
      setFormComponent('Asphalt Concrete Wearing Course');
      setFormSeverity('High');
      setFormRemedialAction('Cold mill affected 50mm wearing course, apply tack coat, and lay fresh dense bitumen macadam/wearing course compacted to standard density.');
      setFormQuantity('approx. 180 m² (L = 90m, W = 2.0m)');
    } else if (presetName === 'crack') {
      setFormTitle('Alligator & Longitudinal Fatigue Cracking');
      setFormDesc('Interconnected fatigue cracking network (alligator pattern) accompanied by localized block cracking along the outer traffic lane.');
      setFormCategory('Pavement / Asphalt Distress');
      setFormRootCause('Drainage / Water Infiltration');
      setFormComponent('Asphalt Concrete Wearing Course');
      setFormSeverity('High');
      setFormRemedialAction('Saw-cut perimeter 300mm into sound pavement, excavate distressed layers, reinstate subbase, and place fresh asphalt overlay with geotextile membrane.');
      setFormQuantity('approx. 75 m²');
    } else if (presetName === 'pothole') {
      setFormTitle('Localized Potholes & Edge Break Distress');
      setFormDesc('Deep potholes (50–80mm depth) with raveling aggregate and pavement edge break encroaching 0.4m into traffic lane.');
      setFormCategory('Pavement / Asphalt Distress');
      setFormRootCause('Drainage / Water Infiltration');
      setFormComponent('Asphalt Concrete Wearing Course');
      setFormSeverity('Critical');
      setFormRemedialAction('Saw-cut rectangular patch to sound base, clean loose material, apply bitumen emulsion tack coat, and compact hot-mix asphalt concrete in lifts.');
      setFormQuantity('approx. 24 m² (6 patches)');
    } else if (presetName === 'culvert') {
      setFormTitle('Pipe/Box Culvert Siltation & Wingwall Scour');
      setFormDesc('Culvert inlet and barrel blocked over 50% by heavy silt and debris sedimentation; right upstream wingwall displays early scour undermining.');
      setFormCategory('Drainage & Culverts');
      setFormRootCause('Environmental / Severe Weather Event');
      setFormComponent('Pipe Culvert & Wingwall');
      setFormSeverity('Medium');
      setFormRemedialAction('Mechanically de-silt culvert barrel and outfall channel; construct stone pitching / gabion apron protection along undermined wingwall.');
      setFormQuantity('1 Culvert Structure (1.2m dia x 14m length)');
    } else if (presetName === 'slope') {
      setFormTitle('Cut / Embankment Slope Slip & Gully Erosion');
      setFormDesc('Localized embankment shoulder slip and runoff gully erosion threatening subbase lateral support along steep fill section.');
      setFormCategory('Earthworks & Slope Stability');
      setFormRootCause('Subgrade Settlement / Slope Movement');
      setFormComponent('Cut / Fill Embankment Slope');
      setFormSeverity('High');
      setFormRemedialAction('Re-grade eroded face, install stepped gabion retaining toe wall and riprap chute drain, compact engineered backfill in 200mm layers.');
      setFormQuantity('approx. 140 m³ backfill + 35 lin. m gabion');
    } else if (presetName === 'guardrail') {
      setFormTitle('Damaged W-Beam Guardrail & Missing Delineators');
      setFormDesc('Three sections of W-beam guardrail deformed due to vehicle side impact, with broken timber/steel posts and 8 missing retro-reflective delineators.');
      setFormCategory('Safety Barriers & Guardrails');
      setFormRootCause('Third-Party / Vehicle Impact Damage');
      setFormComponent('W-Beam Guardrail & Posts');
      setFormSeverity('Medium');
      setFormRemedialAction('Replace 12m deformed steel guardrail beams, install 4 new posts with concrete footings, and mount class 1 reflective delineators.');
      setFormQuantity('12 linear meters + 4 posts');
    } else if (presetName === 'signage') {
      setFormTitle('Faded Road Markings & Tilted Regulatory Signs');
      setFormDesc('Centerline thermoplastic striping severely abraded (<1.0mm thickness) over curve approach with two tilted speed/warning signposts.');
      setFormCategory('Road Markings & Delineators');
      setFormRootCause('Material Quality / Aggregate Deficiency');
      setFormComponent('Thermoplastic Road Markings');
      setFormSeverity('Low');
      setFormRemedialAction('Re-apply retro-reflective thermoplastic lane markings with glass beads to 2.5mm thickness and re-plumb steel signposts in concrete collars.');
      setFormQuantity('350 lin. m striping + 2 signposts');
    }
  };

  // Save Defect Record (supports returning to list OR rapid sequential "Save & Log Another")
  const saveDefectRecord = (stayAndAddAnother = false) => {
    if (!formDesc.trim() && !formTitle.trim()) return;

    setIsSubmitting(true);

    const isRectified = formStatus === 'Rectified' || formStatus === 'Closed';
    const effectiveRectifiedAt = isRectified
      ? (formRectifiedAt ? new Date(formRectifiedAt).toISOString() : new Date().toISOString())
      : undefined;
    const effectiveRectifiedBy = isRectified
      ? (formRectifiedBy.trim() || currentUserObj?.fullName || currentUserObj?.username || 'Contractor Engineer')
      : undefined;

    if (editingDefectId) {
      // UPDATE EXISTING DEFECT
      const updated = defectsList.map(d => {
        if (d.id === editingDefectId) {
          return {
            ...d,
            title: formTitle.trim() || undefined,
            description: formDesc.trim() || formTitle.trim(),
            severity: formSeverity,
            status: formStatus,
            category: formCategory,
            rootCause: formRootCause,
            locationStation: formLocation.trim() || undefined,
            gpsCoordinates: formGps.trim() || undefined,
            laneSide: formLaneSide,
            componentAffected: formComponent.trim() || undefined,
            estimatedQuantity: formQuantity.trim() || undefined,
            estimatedRectificationCostEtb: typeof formCostEtb === 'number' ? formCostEtb : (formCostEtb ? Number(formCostEtb) : undefined),
            reportedBy: formReporter.trim() || 'RE Inspector',
            reportedAt: formTimestamp ? new Date(formTimestamp).toISOString() : d.reportedAt,
            inspectionMethod: formInspectionMethod,
            assignedContractorRep: formContractorRep.trim() || undefined,
            targetRectificationDate: formDeadline.trim() || undefined,
            rectificationMethod: formRemedialAction.trim() || undefined,
            rectifiedAt: effectiveRectifiedAt || (formStatus === 'Open' || formStatus === 'Under Rectification' ? undefined : d.rectifiedAt),
            rectifiedBy: effectiveRectifiedBy || (formStatus === 'Open' || formStatus === 'Under Rectification' ? undefined : d.rectifiedBy),
            closureRemarks: formClosureRemarks.trim() || undefined,
            closureSignOffBy: formClosureSignOffBy.trim() || undefined,
            photoUrl: formPhotoUrl || undefined,
            afterPhotoUrl: formAfterPhotoUrl || undefined,
            remarks: formRemarks.trim() || undefined
          } as DlpDefect;
        }
        return d;
      });

      if (onUpdateProject) {
        onUpdateProject(
          { dlpDefects: updated },
          `DLP Defect Updated: ${formTitle || formDesc.substring(0, 30)} at ${formLocation || 'Site'}`
        );
      }

      setIsSubmitting(false);
      setFormSuccess('Defect details updated successfully!');
      setTimeout(() => {
        setFormSuccess(null);
        setActiveTab('list');
      }, 900);
    } else {
      // ADD NEW DEFECT
      const newDefect: DlpDefect = {
        id: `defect_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        title: formTitle.trim() || undefined,
        description: formDesc.trim() || formTitle.trim(),
        severity: formSeverity,
        status: formStatus,
        category: formCategory,
        rootCause: formRootCause,
        locationStation: formLocation.trim() || undefined,
        gpsCoordinates: formGps.trim() || undefined,
        laneSide: formLaneSide,
        componentAffected: formComponent.trim() || undefined,
        estimatedQuantity: formQuantity.trim() || undefined,
        estimatedRectificationCostEtb: typeof formCostEtb === 'number' ? formCostEtb : (formCostEtb ? Number(formCostEtb) : undefined),
        reportedBy: formReporter.trim() || (currentUserObj?.fullName || currentUserObj?.username || 'RE Inspector'),
        reportedAt: formTimestamp ? new Date(formTimestamp).toISOString() : new Date().toISOString(),
        inspectionMethod: formInspectionMethod,
        assignedContractorRep: formContractorRep.trim() || undefined,
        targetRectificationDate: formDeadline.trim() || undefined,
        rectificationMethod: formRemedialAction.trim() || undefined,
        rectifiedAt: effectiveRectifiedAt,
        rectifiedBy: effectiveRectifiedBy,
        closureRemarks: formClosureRemarks.trim() || undefined,
        closureSignOffBy: formClosureSignOffBy.trim() || undefined,
        photoUrl: formPhotoUrl || undefined,
        afterPhotoUrl: formAfterPhotoUrl || undefined,
        remarks: formRemarks.trim() || undefined
      };

      const updatedDefects = [newDefect, ...defectsList];

      if (onUpdateProject) {
        onUpdateProject(
          { dlpDefects: updatedDefects },
          `Defect Registered for DLP: ${newDefect.severity} severity at ${formLocation || 'Site'}`
        );
      }

      try {
        localStorage.removeItem(draftStorageKey);
      } catch {}

      setIsSubmitting(false);

      if (stayAndAddAnother) {
        const keepReporter = formReporter;
        const keepMethod = formInspectionMethod;
        const keepContractorRep = formContractorRep;
        const keepTimestamp = formTimestamp;
        resetForm(true);
        setFormReporter(keepReporter);
        setFormInspectionMethod(keepMethod);
        setFormContractorRep(keepContractorRep);
        setFormTimestamp(keepTimestamp);
        setFormSuccess('Defect logged! Ready for the next site observation.');
        setTimeout(() => setFormSuccess(null), 2500);
      } else {
        setFormSuccess('Defect successfully logged into DLP register with detailed information!');
        setTimeout(() => {
          resetForm(true);
          setActiveTab('list');
        }, 900);
      }
    }
  };

  // Submit Save (Add or Edit)
  const handleSubmitDefect = (e: React.FormEvent) => {
    e.preventDefault();
    saveDefectRecord(false);
  };

  // Quick Toggle Defect Status
  const handleUpdateDefectStatus = (defectId: string, nextStatus: 'Open' | 'Under Rectification' | 'Rectified' | 'Closed') => {
    const updated = defectsList.map(d => {
      if (d.id === defectId) {
        return {
          ...d,
          status: nextStatus,
          rectifiedAt: (nextStatus === 'Rectified' || nextStatus === 'Closed') ? (d.rectifiedAt || new Date().toISOString()) : d.rectifiedAt,
          rectifiedBy: (nextStatus === 'Rectified' || nextStatus === 'Closed') ? (d.rectifiedBy || currentUserObj?.fullName || currentUserObj?.username || 'Inspector') : d.rectifiedBy
        };
      }
      return d;
    });

    if (onUpdateProject) {
      onUpdateProject({ dlpDefects: updated }, `DLP Defect status changed to ${nextStatus}`);
    }
  };

  // Delete Defect
  const handleDeleteDefect = (defectId: string) => {
    if (!window.confirm('Are you sure you want to delete this defect record from the register?')) return;
    const updated = defectsList.filter(d => d.id !== defectId);
    if (onUpdateProject) {
      onUpdateProject({ dlpDefects: updated }, 'DLP Defect record removed');
    }
  };

  // Save Settings
  const handleSaveSettings = () => {
    if (onUpdateProject) {
      onUpdateProject(
        {
          dlpStartDate: editDlpStartDate.trim() ? editDlpStartDate.trim() : undefined,
          dlpDays: editDlpDays
        },
        'Defect Liability Period (DLP) configuration updated'
      );
    }
    if (markLifecycleCompleted && onUpdateProjectStatus && project.status !== 'Completed' && project.status !== 'Completed and Closed') {
      onUpdateProjectStatus(project.id, 'Completed');
    }
    setActiveTab('list');
  };

  const todayIso = now.toISOString().split('T')[0];

  const getOverdueDays = (defect: DlpDefect): number => {
    if (defect.status !== 'Open' && defect.status !== 'Under Rectification') return 0;
    if (!defect.targetRectificationDate || defect.targetRectificationDate >= todayIso) return 0;
    const target = parseLocalDate(defect.targetRectificationDate);
    if (!target) return 0;
    const diffMs = now.getTime() - target.getTime();
    return Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  };

  const handleCopyGps = async (defectId: string, gps: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(gps);
      }
      setCopiedGpsId(defectId);
      setTimeout(() => {
        setCopiedGpsId(prev => (prev === defectId ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard failures cleanly
    }
  };

  // Filtered & sorted defects
  const SEVERITY_RANK: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };
  const filteredDefects = defectsList
    .filter(d => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        (d.title && d.title.toLowerCase().includes(q)) ||
        d.description.toLowerCase().includes(q) ||
        (d.locationStation && d.locationStation.toLowerCase().includes(q)) ||
        (d.category && d.category.toLowerCase().includes(q)) ||
        (d.componentAffected && d.componentAffected.toLowerCase().includes(q)) ||
        (d.assignedContractorRep && d.assignedContractorRep.toLowerCase().includes(q)) ||
        (d.remarks && d.remarks.toLowerCase().includes(q)) ||
        d.reportedBy.toLowerCase().includes(q);

      const matchesSeverity = severityFilter === 'All' || d.severity === severityFilter;
      const matchesStatus =
        statusFilter === 'All' ||
        (statusFilter === 'RectifiedOrClosed'
          ? d.status === 'Rectified' || d.status === 'Closed'
          : d.status === statusFilter);
      const matchesCategory = categoryFilter === 'All' || d.category === categoryFilter;
      const matchesOverdue = !overdueOnly || getOverdueDays(d) > 0;

      return matchesSearch && matchesSeverity && matchesStatus && matchesCategory && matchesOverdue;
    })
    .sort((a, b) => {
      if (sortBy === 'severity') {
        const diff = (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9);
        if (diff !== 0) return diff;
      } else if (sortBy === 'deadline') {
        const da = a.targetRectificationDate || '9999-12-31';
        const db = b.targetRectificationDate || '9999-12-31';
        if (da !== db) return da.localeCompare(db);
      } else if (sortBy === 'cost') {
        const diff = (b.estimatedRectificationCostEtb || 0) - (a.estimatedRectificationCostEtb || 0);
        if (diff !== 0) return diff;
      } else if (sortBy === 'station') {
        const sa = (a.locationStation || '').toLowerCase();
        const sb = (b.locationStation || '').toLowerCase();
        if (sa !== sb) return sa.localeCompare(sb);
      }
      return new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime();
    });

  const allFilteredExpanded =
    filteredDefects.length > 0 && filteredDefects.every(d => Boolean(expandedDefectIds[d.id]));

  const toggleExpandAll = () => {
    if (allFilteredExpanded) {
      setExpandedDefectIds({});
    } else {
      const next: Record<string, boolean> = {};
      filteredDefects.forEach(d => {
        next[d.id] = true;
      });
      setExpandedDefectIds(next);
    }
  };

  const openCount = defectsList.filter(d => d.status === 'Open').length;
  const underRectCount = defectsList.filter(d => d.status === 'Under Rectification').length;
  const rectifiedCount = defectsList.filter(d => d.status === 'Rectified' || d.status === 'Closed').length;
  const unresolvedCount = openCount + underRectCount;
  const overdueCount = defectsList.filter(d => getOverdueDays(d) > 0).length;
  const criticalOpenCount = defectsList.filter(
    d => d.severity === 'Critical' && (d.status === 'Open' || d.status === 'Under Rectification')
  ).length;
  const resolutionPct = defectsList.length > 0 ? Math.round((rectifiedCount / defectsList.length) * 100) : 100;
  const totalEstimatedCost = defectsList.reduce((acc, d) => acc + (d.estimatedRectificationCostEtb || 0), 0);

  const categoryCounts = DEFECT_CATEGORIES.map(cat => ({
    category: cat,
    count: defectsList.filter(d => d.category === cat).length
  })).filter(c => c.count > 0);

  // Export DLP Defects Register to CSV
  const handleExportDlpCsv = () => {
    const rowsToExport = filteredDefects.length > 0 ? filteredDefects : defectsList;
    const escapeCsv = (val: unknown) => {
      const str = val === undefined || val === null ? '' : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };
    const headers = [
      'No',
      'Title',
      'Category',
      'Severity',
      'Status',
      'Station / Chainage',
      'GPS Coordinates',
      'Carriageway / Lane',
      'Component Affected',
      'Dimensions / Quantity',
      'Est. Cost (ETB)',
      'Root Cause',
      'Inspection Method',
      'Reported By',
      'Reported Date',
      'Contractor Rep',
      'Target Deadline',
      'Overdue Days',
      'Prescribed Remedial Action',
      'Remarks',
      'Rectified Date',
      'Rectified By',
      'RE Sign-Off'
    ];
    const lines = [
      headers.map(escapeCsv).join(','),
      ...rowsToExport.map((d, i) => [
        i + 1,
        d.title || '',
        d.category || '',
        d.severity,
        d.status,
        d.locationStation || '',
        d.gpsCoordinates || '',
        d.laneSide || '',
        d.componentAffected || '',
        d.estimatedQuantity || '',
        d.estimatedRectificationCostEtb ?? '',
        d.rootCause || '',
        d.inspectionMethod || '',
        d.reportedBy,
        d.reportedAt,
        d.assignedContractorRep || '',
        d.targetRectificationDate || '',
        getOverdueDays(d),
        d.rectificationMethod || '',
        d.remarks || '',
        d.rectifiedAt || '',
        d.rectifiedBy || '',
        d.closureSignOffBy || ''
      ].map(escapeCsv).join(','))
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeProjectName = project.name.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
    link.href = url;
    link.setAttribute('download', `ERA_DLP_Defects_${safeProjectName}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Key completeness progress for Add/Edit form
  const formCompletedChecks = [
    Boolean(formTitle.trim()),
    Boolean(formDesc.trim()),
    Boolean(formLocation.trim()),
    Boolean(formComponent.trim()),
    Boolean(formQuantity.trim()),
    Boolean(formContractorRep.trim()),
    Boolean(formDeadline.trim()),
    Boolean(formRemedialAction.trim())
  ].filter(Boolean).length;
  const formCompletenessPct = Math.round((formCompletedChecks / 8) * 100);

  const scrollToFormSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const pad = (n: number) => String(n).padStart(2, '0');

  // Generate & Download PDF Summary Report of all defects logged for this project
  const handleDownloadDlpReport = () => {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'pt',
      format: 'a4'
    });

    const pageWidth = doc.internal.pageSize.getWidth(); // 595.28 pt
    const pageHeight = doc.internal.pageSize.getHeight(); // 841.89 pt
    const margin = STRICT_1_INCH_MARGIN; // Standard border padding (36 pt)
    const contentWidth = pageWidth - margin * 2; // 523.28 pt

    // 1. Header & ERA Logo
    drawEraLogo(doc, margin + 4, margin + 4, 36, {
      withContainer: true,
      containerBg: [255, 255, 255],
      containerBorder: [16, 185, 129]
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42); // slate-900
    doc.text("ETHIOPIAN ROADS ADMINISTRATION", margin + 48, margin + 16);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105); // emerald-600
    doc.text("DEFECT LIABILITY PERIOD (DLP) REGISTER & INSPECTION REPORT", margin + 48, margin + 28);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`Doc Ref: ERA/DLP/${project.id.slice(-8)}/${Date.now().toString().slice(-6)} • Date: ${new Date().toLocaleDateString('en-GB', { dateStyle: 'full' })}`, margin + 48, margin + 38);

    // Divider line
    doc.setDrawColor(16, 185, 129);
    doc.setLineWidth(1.25);
    doc.line(margin + 2, margin + 46, margin + contentWidth - 2, margin + 46);

    let curY = margin + 54;

    // 2. Project Metadata Summary Card Box
    doc.setFillColor(248, 250, 252); // slate-50
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.setLineWidth(0.75);
    doc.roundedRect(margin, curY, contentWidth, 85, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`PROJECT: ${project.name.toUpperCase()}`, margin + 10, curY + 15, { maxWidth: contentWidth - 20 });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);

    const halfW = (contentWidth - 20) / 2;
    const col2X = margin + halfW + 10;

    // Line 1: Employer & Contractor
    doc.text(`Employer: Ethiopian Roads Administration (ERA)`, margin + 10, curY + 28);
    doc.text(`Contractor: ${project.contractor || 'N/A'}`, col2X, curY + 28, { maxWidth: halfW });

    // Line 2: Consultant & Start Date
    doc.text(`Supervision Consultant: ${project.consultant || 'N/A'}`, margin + 10, curY + 41, { maxWidth: halfW - 10 });
    doc.text(`DLP Start Date: ${dlpInfo.startDateStr}`, col2X, curY + 41);

    // Line 3: Expiry & Time Remaining
    doc.text(`DLP Expiry Target: ${dlpInfo.endDateStr} (${dlpInfo.dlpDays} Days)`, margin + 10, curY + 54);
    doc.text(`Remaining: ${dlpInfo.daysRemaining} Days (${dlpInfo.elapsedPct.toFixed(1)}% Elapsed)`, col2X, curY + 54);

    // Line 4: Defects Summary & Estimated Cost
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105);
    doc.text(`Defects Register: ${defectsList.length} Total (${openCount} Open, ${underRectCount} In Progress, ${rectifiedCount} Rectified)`, margin + 10, curY + 68);
    doc.text(`Est. Rectification Cost: ETB ${totalEstimatedCost.toLocaleString()}`, col2X, curY + 68);

    curY += 95;

    // 3. Defects Register Section Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text("REGISTERED DEFECTS & DETAILED SITE DISTRESS LOG", margin, curY);

    curY += 8;

    // Prepare table data
    const tableRows = defectsList.map((d, idx) => ({
      no: String(idx + 1),
      location: `${d.locationStation || 'Site Section'}\n${d.laneSide ? '[' + d.laneSide.split(' ')[0] + ']' : ''}${d.componentAffected ? '\nComp: ' + d.componentAffected : ''}${d.gpsCoordinates ? '\n' + d.gpsCoordinates : ''}`,
      category: `${d.category || 'Pavement'}\n[${d.severity}]${d.rootCause ? '\nCause: ' + d.rootCause : ''}`,
      description: `${d.title ? d.title + '\n' : ''}${d.description}${d.rectificationMethod ? '\nAction: ' + d.rectificationMethod : ''}${d.estimatedQuantity ? '\nQty: ' + d.estimatedQuantity : ''}${d.estimatedRectificationCostEtb ? '\nEst: ETB ' + Number(d.estimatedRectificationCostEtb).toLocaleString() : ''}${d.remarks ? '\nNotes: ' + d.remarks : ''}`,
      reportedBy: `${d.reportedBy}${d.assignedContractorRep ? '\nRep: ' + d.assignedContractorRep : ''}\n${new Date(d.reportedAt).toLocaleDateString()}${d.targetRectificationDate ? '\nDue: ' + d.targetRectificationDate : ''}`,
      status: d.status
    }));

    if (tableRows.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text("No defects currently logged for this project's Defect Liability Period.", margin, curY + 20);
      curY += 40;
    } else {
      curY = drawSafeTable(doc, {
        startY: curY,
        margin,
        maxWidth: contentWidth,
        headerBgColor: [15, 23, 42],
        headerTextColor: [255, 255, 255],
        columns: [
          { header: '#', dataKey: 'no', widthPercent: 5, align: 'center' },
          { header: 'Location / Station / GPS', dataKey: 'location', widthPercent: 18, align: 'left' },
          { header: 'Category & Severity', dataKey: 'category', widthPercent: 16, align: 'left' },
          { header: 'Defect Description, Dimensions & Required Action', dataKey: 'description', widthPercent: 37, align: 'left' },
          { header: 'Reporter & Deadline', dataKey: 'reportedBy', widthPercent: 13, align: 'left' },
          { header: 'Status', dataKey: 'status', widthPercent: 11, align: 'center' },
        ],
        rows: tableRows,
        fontSize: 6.5,
        headerFontSize: 7,
        rowPadding: 3
      });
    }

    // 4. Executive Signatures
    drawUniversalSignatureBlock(doc, currentUserObj, {
      y: Math.max(curY + 10, pageHeight - margin - 75),
      margin,
      contentWidth
    });

    // 5. Post-processing Loop: Draw Strict 1-inch Page Borders and Footers across ALL pages
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);

      // Strict 1-inch Outer Page Border Frame
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(margin, margin, contentWidth, pageHeight - (margin * 2), 4, 4, 'S');

      // Top green accent bar
      doc.setFillColor(16, 185, 129);
      doc.rect(margin + 2, margin + 1, contentWidth - 4, 3, 'F');

      // Bottom footer line
      doc.setDrawColor(226, 232, 240);
      doc.line(margin + 2, pageHeight - margin - 20, pageWidth - margin - 2, pageHeight - margin - 20);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Ethiopian Roads Administration PMIS • DLP Defect Summary Report • ${project.name}`,
        margin + 6,
        pageHeight - margin - 8
      );
      doc.text(
        `Page ${i} of ${totalPages}`,
        pageWidth - margin - 6,
        pageHeight - margin - 8,
        { align: 'right' }
      );
    }

    // Save PDF
    const safeProjectName = project.name.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
    doc.save(`ERA_DLP_Defects_Report_${safeProjectName}_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dlp-modal-title"
        className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto"
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0, y: 10 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.95, opacity: 0, y: 10 }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden my-auto"
        >
          {/* Top Modal Header Banner */}
          <div className={`p-4 sm:p-5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-white transition-all ${
            dlpInfo.isExpired
              ? 'bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 border-blue-500/30'
              : dlpInfo.isNearExpiry
                ? 'bg-gradient-to-r from-slate-900 via-amber-950 to-slate-900 border-amber-500/40'
                : 'bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 border-emerald-500/30'
          }`}>
            <div className="flex items-start gap-3">
              <div className={`p-2.5 rounded-xl shrink-0 ${
                dlpInfo.isExpired 
                  ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30' 
                  : dlpInfo.isNearExpiry 
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30 animate-pulse' 
                    : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
              }`}>
                <Timer className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 id="dlp-modal-title" className="text-sm sm:text-base font-black uppercase tracking-wider text-white">
                    Defect Liability Period (DLP) Dashboard &amp; Defect Log
                  </h2>
                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase border flex items-center gap-1 ${
                    dlpInfo.isExpired
                      ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                      : dlpInfo.isNearExpiry
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 animate-pulse'
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${
                      dlpInfo.isExpired ? 'bg-blue-400' : dlpInfo.isNearExpiry ? 'bg-amber-400 animate-ping' : 'bg-emerald-400 animate-pulse'
                    }`} />
                    {dlpInfo.statusLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-300 font-semibold mt-0.5 truncate max-w-xl">
                  {project.name} • <span className="text-slate-400">{project.contractor || 'Contractor'}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-center">
              {activeTab !== 'add' && (
                <button
                  type="button"
                  onClick={handleOpenAdd}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer active:scale-95 border border-blue-400/30"
                  title="Quickly record a new site defect"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Defect</span>
                </button>
              )}
              {(isAuthorizedAuditAdmin || Boolean(currentUserObj)) && (
                <>
                  <button
                    type="button"
                    onClick={handleExportDlpCsv}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white/10 hover:bg-white/20 text-slate-100 rounded-xl text-xs font-bold transition shadow-xs cursor-pointer active:scale-95 border border-white/20"
                    title="Export defect log to CSV spreadsheet"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadDlpReport}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer active:scale-95 border border-emerald-400/30"
                    title="Generate and download summary PDF report of all defects logged for this project"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Download Report (PDF)</span>
                    <span className="sm:hidden">PDF</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close DLP modal"
                className="p-1.5 text-slate-400 hover:text-white bg-white/10 hover:bg-white/20 rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Real-time Ticking Countdown Banner */}
          <div className="bg-slate-900 text-white p-3 sm:p-4 border-b border-slate-800">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center mb-3">
              <div className="bg-slate-950/80 p-2 sm:p-2.5 rounded-xl border border-slate-800">
                <span className="text-xl sm:text-2xl font-black font-mono text-white block">
                  {dlpInfo.daysRemaining}
                </span>
                <span className="text-[8.5px] font-black uppercase tracking-wider text-slate-400">Days Remaining</span>
              </div>
              <div className="bg-slate-950/80 p-2 sm:p-2.5 rounded-xl border border-slate-800">
                <span className="text-xl sm:text-2xl font-black font-mono text-white block">
                  {pad(dlpInfo.hoursRemaining)}
                </span>
                <span className="text-[8.5px] font-black uppercase tracking-wider text-slate-400">Hours</span>
              </div>
              <div className="bg-slate-950/80 p-2 sm:p-2.5 rounded-xl border border-slate-800">
                <span className="text-xl sm:text-2xl font-black font-mono text-white block">
                  {pad(dlpInfo.minutesRemaining)}
                </span>
                <span className="text-[8.5px] font-black uppercase tracking-wider text-slate-400">Minutes</span>
              </div>
              <div className="bg-slate-950/80 p-2 sm:p-2.5 rounded-xl border border-slate-800">
                <span className={`text-xl sm:text-2xl font-black font-mono block ${
                  dlpInfo.isExpired ? 'text-blue-400' : dlpInfo.isNearExpiry ? 'text-amber-400' : 'text-emerald-400'
                }`}>
                  {pad(dlpInfo.secondsRemaining)}
                </span>
                <span className="text-[8.5px] font-black uppercase tracking-wider text-slate-400">Seconds (Live)</span>
              </div>
            </div>

            {/* Metrics & Progress Bar */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap justify-between items-center text-[10.5px] font-mono text-slate-300">
                <span>Start: <strong className="text-white">{dlpInfo.startDateStr}</strong></span>
                <span>Expiry Date: <strong className="text-white">{dlpInfo.endDateStr}</strong></span>
                <span>Duration: <strong className="text-white">{dlpInfo.dlpDays} Days</strong></span>
                <span>Elapsed: <strong className="text-white">{dlpInfo.daysElapsed}d ({dlpInfo.elapsedPct.toFixed(1)}%)</strong></span>
              </div>
              <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-800">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${dlpInfo.elapsedPct}%` }}
                  transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
                  className={`h-full rounded-full ${
                    dlpInfo.isExpired 
                      ? 'bg-blue-500' 
                      : dlpInfo.isNearExpiry 
                        ? 'bg-gradient-to-r from-amber-500 to-rose-500' 
                        : 'bg-gradient-to-r from-emerald-500 to-teal-400'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Navigation Bar / Tabs */}
          <div className="bg-slate-100 dark:bg-slate-850 px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 overflow-x-auto">
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => {
                  setEditingDefectId(null);
                  setActiveTab('list');
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'list'
                    ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs border border-slate-200 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Defects Register</span>
                <span className={`ml-1 px-1.5 py-0.2 text-[9.5px] rounded-full font-mono font-extrabold ${
                  openCount > 0 
                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' 
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}>
                  {defectsList.length}
                </span>
              </button>

              <button
                onClick={handleOpenAdd}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'add'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Register New Defect</span>
              </button>

              {activeTab === 'edit' && editingDefectId && (
                <button
                  onClick={() => setActiveTab('edit')}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-600 text-white shadow-xs flex items-center gap-1.5"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>Edit Defect Details</span>
                </button>
              )}
            </div>

            <button
              onClick={() => {
                setEditingDefectId(null);
                setActiveTab('settings');
              }}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs border border-slate-200 dark:border-slate-700'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
              title="Configure DLP Settings & Dates"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">DLP Settings</span>
            </button>
          </div>

          {/* Modal Main Body */}
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
            
            {/* TAB 1: DEFECTS REGISTER / LIST */}
            {activeTab === 'list' && (
              <div className="space-y-3.5">
                {/* Interactive KPI Summary bar (click any status card to filter) */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('All');
                      setOverdueOnly(false);
                    }}
                    className={`p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border text-center cursor-pointer transition hover:border-slate-400 ${
                      statusFilter === 'All' && !overdueOnly
                        ? 'border-slate-500 ring-2 ring-slate-400/40'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Total Logged</span>
                    <span className="font-extrabold text-slate-800 dark:text-white text-sm">{defectsList.length} Items</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter(prev => (prev === 'Open' ? 'All' : 'Open'))}
                    className={`p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border text-center cursor-pointer transition hover:border-rose-400 ${
                      statusFilter === 'Open'
                        ? 'border-rose-500 ring-2 ring-rose-500/40'
                        : 'border-rose-200 dark:border-rose-900/40'
                    }`}
                  >
                    <span className="text-rose-600 dark:text-rose-400 text-[10px] uppercase font-bold block">Open Defects</span>
                    <span className="font-extrabold text-rose-700 dark:text-rose-300 text-sm">{openCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter(prev => (prev === 'Under Rectification' ? 'All' : 'Under Rectification'))}
                    className={`p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border text-center cursor-pointer transition hover:border-amber-400 ${
                      statusFilter === 'Under Rectification'
                        ? 'border-amber-500 ring-2 ring-amber-500/40'
                        : 'border-amber-200 dark:border-amber-900/40'
                    }`}
                  >
                    <span className="text-amber-600 dark:text-amber-400 text-[10px] uppercase font-bold block">Under Rectification</span>
                    <span className="font-extrabold text-amber-700 dark:text-amber-300 text-sm">{underRectCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter(prev => (prev === 'RectifiedOrClosed' ? 'All' : 'RectifiedOrClosed'))}
                    className={`p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border text-center cursor-pointer transition hover:border-emerald-400 ${
                      statusFilter === 'RectifiedOrClosed'
                        ? 'border-emerald-500 ring-2 ring-emerald-500/40'
                        : 'border-emerald-200 dark:border-emerald-900/40'
                    }`}
                  >
                    <span className="text-emerald-600 dark:text-emerald-400 text-[10px] uppercase font-bold block">Rectified &amp; Closed</span>
                    <span className="font-extrabold text-emerald-700 dark:text-emerald-300 text-sm">{rectifiedCount}</span>
                  </button>
                  <div className="col-span-2 sm:col-span-1 p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900/40">
                    <span className="text-purple-600 dark:text-purple-400 text-[10px] uppercase font-bold block">Est. Liability</span>
                    <span className="font-extrabold font-mono text-purple-700 dark:text-purple-300 text-xs sm:text-sm truncate block">
                      ETB {totalEstimatedCost.toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* FAC Readiness & Defect Resolution Progress Strip */}
                <div className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-black border ${
                      unresolvedCount > 0
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                        : dlpInfo.isExpired
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                    }`}>
                      {unresolvedCount > 0 ? <ShieldAlert className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                      {unresolvedCount > 0
                        ? `FAC Held — ${unresolvedCount} Unresolved Defect${unresolvedCount > 1 ? 's' : ''}`
                        : dlpInfo.isExpired
                          ? 'FAC Eligible — DLP Complete & Zero Open Defects'
                          : `Monitoring Active — ${defectsList.length === 0 ? 'Zero Defects Logged' : 'All Defects Rectified'}`}
                    </span>

                    {overdueCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setOverdueOnly(prev => !prev)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                          overdueOnly
                            ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                            : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800 hover:bg-rose-100'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        <span>{overdueCount} Past Deadline {overdueOnly ? '(Active)' : '— Filter'}</span>
                      </button>
                    )}

                    {criticalOpenCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setSeverityFilter(prev => (prev === 'Critical' ? 'All' : 'Critical'))}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                          severityFilter === 'Critical'
                            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                            : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 hover:bg-amber-100'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" />
                        <span>{criticalOpenCount} Critical Open</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 min-w-[210px]">
                    <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      Resolution Rate:
                    </span>
                    <div className="flex-1 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden min-w-[90px]">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${resolutionPct}%` }}
                        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full bg-emerald-500"
                      />
                    </div>
                    <span className="text-[11px] font-mono font-black text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {rectifiedCount}/{defectsList.length} ({resolutionPct}%)
                    </span>
                  </div>
                </div>

                {/* Category Distribution Pills */}
                {categoryCounts.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                    <span className="font-bold text-slate-400 uppercase mr-0.5">Categories:</span>
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('All')}
                      className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition ${
                        categoryFilter === 'All'
                          ? 'bg-slate-900 dark:bg-emerald-600 text-white border-slate-900 dark:border-emerald-600'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                      }`}
                    >
                      All ({defectsList.length})
                    </button>
                    {categoryCounts.map(item => (
                      <button
                        key={item.category}
                        type="button"
                        onClick={() => setCategoryFilter(prev => (prev === item.category ? 'All' : item.category))}
                        className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition ${
                          categoryFilter === item.category
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                        }`}
                      >
                        {item.category} ({item.count})
                      </button>
                    ))}
                  </div>
                )}

                {/* Filter & Sort controls */}
                <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5 bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search by title, description, station, component, contractor rep, or notes..."
                      aria-label="Search logged defects"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500 font-medium text-slate-800 dark:text-slate-200 text-xs"
                    />
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Status Filter */}
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Status:</span>
                      <select
                        aria-label="Filter by status"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value as any)}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold px-2 py-1 rounded-lg outline-none cursor-pointer"
                      >
                        <option value="All">All Statuses</option>
                        <option value="Open">Open</option>
                        <option value="Under Rectification">Under Rectification</option>
                        <option value="RectifiedOrClosed">Rectified &amp; Closed</option>
                        <option value="Rectified">Rectified Only</option>
                        <option value="Closed">Closed Only</option>
                      </select>
                    </div>

                    {/* Severity Filter */}
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Severity:</span>
                      <select
                        aria-label="Filter by severity"
                        value={severityFilter}
                        onChange={(e) => setSeverityFilter(e.target.value as any)}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold px-2 py-1 rounded-lg outline-none cursor-pointer"
                      >
                        <option value="All">All Severities</option>
                        <option value="Critical">Critical</option>
                        <option value="High">High</option>
                        <option value="Medium">Medium</option>
                        <option value="Low">Low</option>
                      </select>
                    </div>

                    {/* Category Filter */}
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Category:</span>
                      <select
                        aria-label="Filter by category"
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold px-2 py-1 rounded-lg outline-none cursor-pointer max-w-[150px] truncate"
                      >
                        <option value="All">All Categories</option>
                        {DEFECT_CATEGORIES.map(cat => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </div>

                    {/* Sort Order */}
                    <div className="flex items-center gap-1">
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      <select
                        aria-label="Sort defects"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as any)}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold px-2 py-1 rounded-lg outline-none cursor-pointer"
                      >
                        <option value="newest">Sort: Newest</option>
                        <option value="severity">Sort: Severity</option>
                        <option value="deadline">Sort: Deadline</option>
                        <option value="cost">Sort: Est. Cost</option>
                        <option value="station">Sort: Station</option>
                      </select>
                    </div>

                    {filteredDefects.length > 0 && (
                      <button
                        type="button"
                        onClick={toggleExpandAll}
                        className="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-300 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        title={allFilteredExpanded ? 'Collapse all defect details' : 'Expand all defect details'}
                      >
                        <ChevronsUpDown className="w-3 h-3" />
                        <span>{allFilteredExpanded ? 'Collapse All' : 'Expand All'}</span>
                      </button>
                    )}

                    {(searchQuery || statusFilter !== 'All' || severityFilter !== 'All' || categoryFilter !== 'All' || overdueOnly) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setStatusFilter('All');
                          setSeverityFilter('All');
                          setCategoryFilter('All');
                          setOverdueOnly(false);
                        }}
                        className="px-2 py-1 text-blue-600 dark:text-blue-400 hover:underline font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Defects Cards List */}
                {filteredDefects.length === 0 ? (
                  <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/30 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl space-y-2">
                    <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto opacity-80" />
                    <p className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                      {defectsList.length === 0 
                        ? "No defects currently flagged for this Defect Liability Period." 
                        : "No defects match the selected filters."}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                      Use the "+ Register New Defect" button above to log any road surface distress, structural cracks, drainage issues, or guardrail damage discovered during inspections.
                    </p>
                    <button
                      onClick={handleOpenAdd}
                      className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer transition active:scale-95"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Log & Register First Defect</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredDefects.map((defect, idx) => {
                      const isCritical = defect.severity === 'Critical';
                      const isHigh = defect.severity === 'High';
                      const isMedium = defect.severity === 'Medium';
                      const isClosed = defect.status === 'Rectified' || defect.status === 'Closed';
                      const isUnderRect = defect.status === 'Under Rectification';
                      const isExpanded = !!expandedDefectIds[defect.id];
                      const overdueDays = getOverdueDays(defect);

                      return (
                        <div
                          key={defect.id}
                          className={`rounded-xl border transition-all overflow-hidden ${
                            isClosed
                              ? 'bg-slate-50/90 dark:bg-slate-850/60 border-slate-200 dark:border-slate-800 opacity-85'
                              : isCritical
                                ? 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200 dark:border-rose-900/60 shadow-xs'
                                : isHigh
                                  ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900/60'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          {/* Card Header Top */}
                          <div className="p-3.5 sm:p-4 pb-2.5 border-b border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-[11px] font-bold text-slate-400">
                                #{idx + 1}
                              </span>

                              {/* Severity Badge */}
                              <span className={`px-2 py-0.5 rounded-md text-[9.5px] font-extrabold uppercase border flex items-center gap-1 shrink-0 ${
                                isCritical
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/80 dark:text-rose-200 border-rose-300 dark:border-rose-800'
                                  : isHigh
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/80 dark:text-amber-200 border-amber-300 dark:border-amber-800'
                                    : isMedium
                                      ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/80 dark:text-yellow-200 border-yellow-300 dark:border-yellow-800'
                                      : 'bg-blue-100 text-blue-800 dark:bg-blue-900/80 dark:text-blue-200 border-blue-300 dark:border-blue-800'
                              }`}>
                                {isCritical && <AlertTriangle className="w-3 h-3 text-rose-600 animate-pulse" />}
                                {defect.severity} Severity
                              </span>

                              {overdueDays > 0 && (
                                <span className="px-2 py-0.5 rounded-md text-[9.5px] font-extrabold uppercase bg-rose-600 text-white border border-rose-700 flex items-center gap-1 shrink-0">
                                  <Clock className="w-3 h-3" />
                                  Overdue {overdueDays}d
                                </span>
                              )}

                              {/* Category Badge */}
                              {defect.category && (
                                <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700">
                                  {defect.category}
                                </span>
                              )}

                              {/* Station / Chainage */}
                              {defect.locationStation && (
                                <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-900/40">
                                  <MapPin className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                  {defect.locationStation}
                                </span>
                              )}
                            </div>

                            {/* Status controls & Action Buttons */}
                            <div className="flex items-center gap-1.5 self-end sm:self-auto flex-wrap">
                              {/* Inline Status Selector */}
                              <select
                                aria-label={`Status for ${defect.title || defect.description}`}
                                value={defect.status}
                                onChange={(e) => handleUpdateDefectStatus(defect.id, e.target.value as any)}
                                className={`px-2 py-1 rounded-lg text-[10px] font-extrabold uppercase border outline-none cursor-pointer ${
                                  isClosed
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                                    : isUnderRect
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-800'
                                      : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                                }`}
                              >
                                <option value="Open">Open</option>
                                <option value="Under Rectification">Under Rectification</option>
                                <option value="Rectified">Rectified</option>
                                <option value="Closed">Closed</option>
                              </select>

                              {/* DUPLICATE BUTTON */}
                              <button
                                type="button"
                                onClick={() => handleDuplicateDefect(defect)}
                                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg text-[10.5px] font-bold transition flex items-center gap-1 cursor-pointer"
                                title="Clone category, component, and contractor assignment into a new defect"
                              >
                                <Copy className="w-3 h-3" />
                                <span className="hidden sm:inline">Duplicate</span>
                              </button>

                              {/* EDIT BUTTON */}
                              <button
                                type="button"
                                onClick={() => handleStartEdit(defect)}
                                className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-lg text-[10.5px] font-bold transition flex items-center gap-1 cursor-pointer active:scale-95"
                                title="Edit full detailed defect information"
                              >
                                <Edit className="w-3 h-3" />
                                <span>Edit</span>
                              </button>

                              {/* Toggle Expand Button */}
                              <button
                                type="button"
                                onClick={() => toggleExpand(defect.id)}
                                className="p-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 rounded transition cursor-pointer"
                                title={isExpanded ? "Collapse Details" : "View Full Detailed Information"}
                                aria-label={isExpanded ? "Collapse Details" : "View Full Detailed Information"}
                              >
                                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                              </button>

                              {/* Delete Button */}
                              <button
                                type="button"
                                onClick={() => handleDeleteDefect(defect.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded transition cursor-pointer"
                                title="Delete defect record"
                                aria-label="Delete defect record"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Card Body Primary View */}
                          <div className="p-3.5 sm:p-4 pt-3 flex flex-col sm:flex-row gap-3">
                            <div className="flex-1 space-y-2">
                              {defect.title && (
                                <h4 className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                                  <span>{defect.title}</span>
                                </h4>
                              )}

                              <p className="text-xs font-medium text-slate-700 dark:text-slate-200 leading-relaxed">
                                {defect.description}
                              </p>

                              {/* Key quick pills */}
                              <div className="flex flex-wrap items-center gap-2 pt-1 text-[10.5px]">
                                {defect.laneSide && (
                                  <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded font-mono">
                                    Lane: {defect.laneSide}
                                  </span>
                                )}
                                {defect.componentAffected && (
                                  <span className="px-2 py-0.5 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 rounded font-medium border border-blue-200/50 dark:border-blue-900/40">
                                    Component: {defect.componentAffected}
                                  </span>
                                )}
                                {defect.estimatedQuantity && (
                                  <span className="px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 rounded font-mono font-bold border border-emerald-200/50 dark:border-emerald-900/40">
                                    Qty: {defect.estimatedQuantity}
                                  </span>
                                )}
                                {defect.estimatedRectificationCostEtb !== undefined && (
                                  <span className="px-2 py-0.5 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 rounded font-mono font-bold border border-purple-200/50 dark:border-purple-900/40">
                                    Est. Cost: ETB {Number(defect.estimatedRectificationCostEtb).toLocaleString()}
                                  </span>
                                )}
                                {defect.targetRectificationDate && (
                                  <span className={`px-2 py-0.5 rounded font-mono font-bold flex items-center gap-1 border ${
                                    overdueDays > 0
                                      ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200/50 dark:border-amber-900/40'
                                  }`}>
                                    <Calendar className="w-3 h-3" />
                                    Deadline: {defect.targetRectificationDate}{overdueDays > 0 ? ` (${overdueDays}d overdue)` : ''}
                                  </span>
                                )}
                              </div>

                              {/* Action required / Remarks summary */}
                              {(defect.rectificationMethod || defect.remarks) && (
                                <p className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                                  <strong className="text-slate-800 dark:text-slate-200">Required Remedial Action:</strong> {defect.rectificationMethod || defect.remarks}
                                </p>
                              )}

                              {/* Reporter & Timestamp */}
                              <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-400 font-mono pt-1">
                                <span className="flex items-center gap-1">
                                  <UserIcon className="w-3 h-3 text-slate-400" />
                                  Logged by: <strong className="text-slate-600 dark:text-slate-300">{defect.reportedBy}</strong>
                                </span>
                                <span className="flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-slate-400" />
                                  Date: {formatDateStr(defect.reportedAt, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                </span>
                                {defect.rectifiedAt && (
                                  <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Rectified: {formatDateStr(defect.rectifiedAt, { year: 'numeric', month: 'short', day: 'numeric' })}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Photos Side-by-Side Thumbnail Preview */}
                            <div className="flex sm:flex-col gap-2 shrink-0">
                              {defect.photoUrl && (
                                <div className="relative group">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewPhoto({
                                        title: defect.title || defect.locationStation || 'Site Distress Evidence',
                                        beforeUrl: defect.photoUrl,
                                        afterUrl: defect.afterPhotoUrl,
                                        mode: 'before'
                                      })
                                    }
                                    className="block relative w-20 h-20 sm:w-24 sm:h-24 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 hover:opacity-90 transition cursor-pointer"
                                  >
                                    <img src={defect.photoUrl} alt="Initial Defect" className="w-full h-full object-cover" />
                                    <span className="absolute bottom-1 right-1 bg-black/70 text-white text-[8px] px-1 py-0.5 rounded font-mono font-bold">
                                      Distress
                                    </span>
                                  </button>
                                </div>
                              )}

                              {defect.afterPhotoUrl && (
                                <div className="relative group">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewPhoto({
                                        title: defect.title || defect.locationStation || 'Rectification Verification',
                                        beforeUrl: defect.photoUrl,
                                        afterUrl: defect.afterPhotoUrl,
                                        mode: defect.photoUrl ? 'compare' : 'after'
                                      })
                                    }
                                    className="block relative w-20 h-20 sm:w-24 sm:h-24 rounded-lg overflow-hidden border border-emerald-300 dark:border-emerald-700 hover:opacity-90 transition cursor-pointer"
                                  >
                                    <img src={defect.afterPhotoUrl} alt="After Rectification" className="w-full h-full object-cover" />
                                    <span className="absolute bottom-1 right-1 bg-emerald-700 text-white text-[8px] px-1 py-0.5 rounded font-mono font-bold">
                                      Rectified
                                    </span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* EXPANDED DETAILED INFORMATION SECTION */}
                          {isExpanded && (
                            <div className="p-3.5 sm:p-4 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs animate-fadeIn">
                              <div className="flex items-center justify-between pb-1.5 border-b border-slate-200 dark:border-slate-700">
                                <span className="font-extrabold uppercase text-[10.5px] text-slate-900 dark:text-white flex items-center gap-1.5">
                                  <Layers className="w-3.5 h-3.5 text-emerald-600" />
                                  Comprehensive Defect Dossier & Engineering Metadata
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(defect)}
                                  className="text-[10px] font-bold text-amber-600 hover:underline flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit className="w-3 h-3" /> Edit Detailed Info
                                </button>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                                {/* Column 1: Classification & Location */}
                                <div className="space-y-1.5 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                                  <div className="text-[10px] font-black uppercase text-slate-400">1. Spatial & Defect Classification</div>
                                  <div><strong className="text-slate-600 dark:text-slate-400">Category:</strong> <span className="font-semibold text-slate-900 dark:text-white">{defect.category || 'N/A'}</span></div>
                                  <div><strong className="text-slate-600 dark:text-slate-400">Root Cause:</strong> <span className="font-semibold text-slate-900 dark:text-white">{defect.rootCause || 'N/A'}</span></div>
                                  <div><strong className="text-slate-600 dark:text-slate-400">Station / Chainage:</strong> <span className="font-mono font-bold text-emerald-600">{defect.locationStation || 'N/A'}</span></div>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <strong className="text-slate-600 dark:text-slate-400">GPS Coordinates:</strong>
                                    <span className="font-mono text-slate-700 dark:text-slate-300">{defect.gpsCoordinates || 'N/A'}</span>
                                    {defect.gpsCoordinates && (
                                      <button
                                        type="button"
                                        onClick={() => handleCopyGps(defect.id, defect.gpsCoordinates!)}
                                        className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950 text-[9.5px] font-mono font-bold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 cursor-pointer inline-flex items-center gap-1"
                                        title="Copy GPS coordinates"
                                      >
                                        {copiedGpsId === defect.id ? <Check className="w-2.5 h-2.5 text-emerald-600" /> : <Copy className="w-2.5 h-2.5" />}
                                        <span>{copiedGpsId === defect.id ? 'Copied' : 'Copy'}</span>
                                      </button>
                                    )}
                                  </div>
                                  <div><strong className="text-slate-600 dark:text-slate-400">Carriageway / Lane:</strong> <span className="font-semibold text-slate-800 dark:text-slate-200">{defect.laneSide || 'N/A'}</span></div>
                                  <div><strong className="text-slate-600 dark:text-slate-400">Component Affected:</strong> <span className="font-semibold text-slate-800 dark:text-slate-200">{defect.componentAffected || 'N/A'}</span></div>
                                  <div><strong className="text-slate-600 dark:text-slate-400">Distress Dimensions / Qty:</strong> <span className="font-mono font-bold text-slate-900 dark:text-white">{defect.estimatedQuantity || 'N/A'}</span></div>
                                </div>

                                {/* Column 2: Assignment & Remedial Workflow */}
                                <div className="space-y-1.5 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                                  <div className="text-[10px] font-black uppercase text-slate-400">2. Inspection & Rectification Workflow</div>
                                  <div><strong className="text-slate-600 dark:text-slate-400">Inspection Method:</strong> <span className="font-semibold text-slate-900 dark:text-white">{defect.inspectionMethod || 'Visual Site Walkover'}</span></div>
                                  <div><strong className="text-slate-600 dark:text-slate-400">Assigned Contractor Rep:</strong> <span className="font-semibold text-slate-800 dark:text-slate-200">{defect.assignedContractorRep || project.contractor || 'Contractor Site Team'}</span></div>
                                  <div><strong className="text-slate-600 dark:text-slate-400">Rectification Target Deadline:</strong> <span className="font-mono font-bold text-amber-600">{defect.targetRectificationDate || 'Within 14 Calendar Days'}</span></div>
                                  <div><strong className="text-slate-600 dark:text-slate-400">Estimated Cost:</strong> <span className="font-mono font-black text-purple-600">{defect.estimatedRectificationCostEtb ? `ETB ${defect.estimatedRectificationCostEtb.toLocaleString()}` : 'N/A (Contractor DLP Obligation)'}</span></div>
                                  {defect.rectifiedBy && (
                                    <div><strong className="text-slate-600 dark:text-slate-400">Rectified By / Team:</strong> <span className="font-semibold text-emerald-600">{defect.rectifiedBy}</span></div>
                                  )}
                                  {defect.closureRemarks && (
                                    <div><strong className="text-slate-600 dark:text-slate-400">Closure Verification Notes:</strong> <span className="italic text-slate-700 dark:text-slate-300">{defect.closureRemarks}</span></div>
                                  )}
                                  {defect.closureSignOffBy && (
                                    <div><strong className="text-slate-600 dark:text-slate-400">Resident Engineer Sign-off:</strong> <span className="font-bold text-slate-900 dark:text-white">{defect.closureSignOffBy}</span></div>
                                  )}
                                </div>
                              </div>

                              {/* Prescribed remedial procedure & general site remarks */}
                              {(defect.rectificationMethod || defect.remarks) && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  {defect.rectificationMethod && (
                                    <div className="p-3 bg-emerald-50/60 dark:bg-emerald-950/30 rounded-xl border border-emerald-200/60 dark:border-emerald-900/50">
                                      <div className="text-[10px] font-black uppercase text-emerald-800 dark:text-emerald-300 mb-1 flex items-center gap-1">
                                        <Wrench className="w-3 h-3 text-emerald-600" />
                                        Prescribed Remedial Procedure / Specification
                                      </div>
                                      <p className="text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed font-medium">
                                        {defect.rectificationMethod}
                                      </p>
                                    </div>
                                  )}
                                  {defect.remarks && (
                                    <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                                      <div className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 mb-1 flex items-center gap-1">
                                        <FileText className="w-3 h-3 text-slate-500" />
                                        Field Inspection Remarks / Notes
                                      </div>
                                      <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
                                        {defect.remarks}
                                      </p>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2 & TAB 3: REGISTER NEW DEFECT / EDIT DEFECT FORM */}
            {(activeTab === 'add' || activeTab === 'edit') && (
              <form onSubmit={handleSubmitDefect} className="space-y-4 max-w-4xl mx-auto bg-slate-50 dark:bg-slate-800/30 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-2">
                    <div className={`p-1.5 rounded-lg ${
                      activeTab === 'edit'
                        ? 'bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400'
                        : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400'
                    }`}>
                      {activeTab === 'edit' ? <Edit className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    </div>
                    <div>
                      <h3 className="text-xs sm:text-sm font-black uppercase text-slate-900 dark:text-white">
                        {activeTab === 'edit' ? 'Edit Detailed Defect Information' : 'Register & Flag New DLP Defect'}
                      </h3>
                      <p className="text-[10px] text-slate-500">
                        {activeTab === 'edit' ? 'Modify engineering distress parameters, location, and remedial actions' : 'Record full site distress details, station/GPS, contractor assignment, and photos'}
                      </p>
                    </div>
                  </div>

                  {/* Form Completeness Indicator */}
                  <div className="flex items-center gap-2 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0">
                    <span className="text-[10px] font-bold uppercase text-slate-500">Detail Score</span>
                    <div className="w-20 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${formCompletenessPct}%` }}
                        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full bg-emerald-500"
                      />
                    </div>
                    <span className="text-[11px] font-mono font-black text-emerald-600 dark:text-emerald-400">
                      {formCompletedChecks}/8
                    </span>
                  </div>
                </div>

                {/* Preset Buttons (visible on all viewports) & Section Quick-Jump Nav */}
                <div className="space-y-2">
                  {activeTab === 'add' && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      <span className="font-bold text-slate-500 dark:text-slate-400 uppercase mr-0.5">Quick Presets:</span>
                      {[
                        { key: 'rutting', label: 'Asphalt Rutting' },
                        { key: 'crack', label: 'Fatigue Cracking' },
                        { key: 'pothole', label: 'Potholes / Edge Break' },
                        { key: 'culvert', label: 'Culvert Silt / Scour' },
                        { key: 'slope', label: 'Slope Erosion' },
                        { key: 'guardrail', label: 'Guardrail Damage' },
                        { key: 'signage', label: 'Markings & Signs' }
                      ].map(p => (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => applyPreset(p.key)}
                          className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-400 rounded-lg font-semibold text-slate-700 dark:text-slate-300 cursor-pointer transition"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1.5 text-[10.5px] bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
                    <span className="font-bold text-slate-400 uppercase px-1.5">Jump to:</span>
                    <button type="button" onClick={() => scrollToFormSection('dlp-sec-summary')} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer">
                      1. Summary
                    </button>
                    <button type="button" onClick={() => scrollToFormSection('dlp-sec-location')} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer">
                      2. Location &amp; Cost
                    </button>
                    <button type="button" onClick={() => scrollToFormSection('dlp-sec-assignment')} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer">
                      3. Assignment &amp; Method
                    </button>
                    <button type="button" onClick={() => scrollToFormSection('dlp-sec-photos')} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer">
                      4. Photos
                    </button>
                    {(formStatus === 'Rectified' || formStatus === 'Closed') && (
                      <button type="button" onClick={() => scrollToFormSection('dlp-sec-closure')} className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-semibold cursor-pointer">
                        5. Closure Sign-off
                      </button>
                    )}
                  </div>
                </div>

                {hasRestoredDraft && activeTab === 'add' && (
                  <div className="p-2.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl text-blue-800 dark:text-blue-200 text-xs flex items-center justify-between gap-2">
                    <span className="font-semibold">Unsaved defect draft automatically restored from your previous session.</span>
                    <button
                      type="button"
                      onClick={() => resetForm(true)}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-700 text-blue-700 dark:text-blue-300 font-bold text-[11px] hover:bg-blue-100 cursor-pointer shrink-0"
                    >
                      Discard Draft
                    </button>
                  </div>
                )}

                {formSuccess && (
                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{formSuccess}</span>
                  </div>
                )}

                {/* SECTION 1: CLASSIFICATION & SUMMARY */}
                <div id="dlp-sec-summary" className="space-y-3 bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[10.5px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 pb-1 border-b border-slate-100 dark:border-slate-800">
                    <Layers className="w-3.5 h-3.5" />
                    1. Defect Title &amp; Classification
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Defect Title */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-title" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Defect Title / Headline Summary
                      </label>
                      <input
                        id="dlp-form-title"
                        type="text"
                        value={formTitle}
                        onChange={(e) => setFormTitle(e.target.value)}
                        placeholder="e.g. Severe Asphalt Rutting & Shoving"
                        className="w-full bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 px-3 py-1.5 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
                      />
                    </div>

                    {/* Defect Category */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-category" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Defect Category <span className="text-rose-500">*</span>
                      </label>
                      <select
                        id="dlp-form-category"
                        value={formCategory}
                        onChange={(e) => setFormCategory(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                      >
                        {DEFECT_CATEGORIES.map(cat => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Severity & Status */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Severity Level */}
                    <div className="space-y-1">
                      <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Severity Level <span className="text-rose-500">*</span>
                      </span>
                      <div className="grid grid-cols-4 gap-1" role="group" aria-label="Defect Severity">
                        {(['Low', 'Medium', 'High', 'Critical'] as const).map((sev) => (
                          <button
                            key={sev}
                            type="button"
                            onClick={() => setFormSeverity(sev)}
                            className={`py-1.5 px-1 rounded-lg text-[10.5px] font-extrabold uppercase border transition cursor-pointer text-center ${
                              formSeverity === sev
                                ? (sev === 'Critical'
                                    ? 'bg-rose-600 text-white border-rose-600'
                                    : sev === 'High'
                                      ? 'bg-amber-600 text-white border-amber-600'
                                      : sev === 'Medium'
                                        ? 'bg-yellow-500 text-slate-950 border-yellow-500 font-black'
                                        : 'bg-blue-600 text-white border-blue-600')
                                : 'bg-slate-50 dark:bg-slate-850 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                            }`}
                          >
                            {sev}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Defect Status */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-status" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Defect Status <span className="text-rose-500">*</span>
                      </label>
                      <select
                        id="dlp-form-status"
                        value={formStatus}
                        onChange={(e) => setFormStatus(e.target.value as any)}
                        className="w-full bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                      >
                        <option value="Open">Open (Action Pending by Contractor)</option>
                        <option value="Under Rectification">Under Rectification (Work In Progress)</option>
                        <option value="Rectified">Rectified (Awaiting Final Sign-off)</option>
                        <option value="Closed">Closed &amp; Approved</option>
                      </select>
                    </div>
                  </div>

                  {/* Defect Description */}
                  <div className="space-y-1">
                    <label htmlFor="dlp-form-desc" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center justify-between gap-2">
                      <span>Detailed Distress Description <span className="text-rose-500">*</span></span>
                      <span className="text-[10px] font-normal text-slate-400">Provide exact engineering visual distress observations</span>
                    </label>
                    <textarea
                      id="dlp-form-desc"
                      required
                      rows={3}
                      value={formDesc}
                      onChange={(e) => setFormDesc(e.target.value)}
                      placeholder="e.g. Severe longitudinal rutting (>25mm depth) and alligator fatigue cracking observed along outer wheel path; localized water ponding and raveling during rain events..."
                      className="w-full bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 px-3 py-2 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                    />
                  </div>

                  {/* Root cause */}
                  <div className="space-y-1">
                    <label htmlFor="dlp-form-rootcause" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                      Suspected Root Cause / Distress Mechanism
                    </label>
                    <select
                      id="dlp-form-rootcause"
                      value={formRootCause}
                      onChange={(e) => setFormRootCause(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                    >
                      {DEFECT_ROOT_CAUSES.map(rc => (
                        <option key={rc} value={rc}>{rc}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* SECTION 2: SPATIAL LOCATION, STATION, GPS & DIMENSIONS */}
                <div id="dlp-sec-location" className="space-y-3 bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[10.5px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center justify-between gap-1.5 pb-1 border-b border-slate-100 dark:border-slate-800 flex-wrap">
                    <span className="flex items-center gap-1.5">
                      <Compass className="w-3.5 h-3.5" />
                      2. Location, Spatial Station &amp; Physical Dimensions
                    </span>
                    {project.lengthKm ? (
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 normal-case">
                        Corridor Range: Km 0+000 – Km {project.lengthKm}+000
                      </span>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Location / Station */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-station" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Station / Chainage / Landmark
                      </label>
                      <div className="relative">
                        <MapPin className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-emerald-600" />
                        <input
                          id="dlp-form-station"
                          type="text"
                          value={formLocation}
                          onChange={(e) => setFormLocation(e.target.value)}
                          placeholder="e.g. Km 24+150 - Km 24+320 or Abay Bridge Pier 2"
                          className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    {/* GPS Coordinates */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-gps" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        GPS Coordinates (Lat, Long)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          id="dlp-form-gps"
                          type="text"
                          value={formGps}
                          onChange={(e) => setFormGps(e.target.value)}
                          placeholder="e.g. 9.03210, 38.74560"
                          className="flex-1 px-3 py-1.5 bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={handleCaptureGps}
                          disabled={geoLoading}
                          className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-60"
                          title="Auto-capture current device GPS location"
                        >
                          <Navigation className="w-3 h-3" />
                          <span>{geoLoading ? 'Locating...' : 'Use GPS'}</span>
                        </button>
                      </div>
                      {geoError && (
                        <p className="text-[10px] text-rose-600 dark:text-rose-400 font-medium">{geoError}</p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Lane Side */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-lane" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Carriageway / Lane Side
                      </label>
                      <select
                        id="dlp-form-lane"
                        value={formLaneSide}
                        onChange={(e) => setFormLaneSide(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                      >
                        {CARRIAGEWAY_LANE_SIDES.map(side => (
                          <option key={side} value={side}>{side}</option>
                        ))}
                      </select>
                    </div>

                    {/* Component Affected */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-component" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Structural / Road Component Affected
                      </label>
                      <input
                        id="dlp-form-component"
                        type="text"
                        list="dlp-component-suggestions"
                        value={formComponent}
                        onChange={(e) => setFormComponent(e.target.value)}
                        placeholder="e.g. Asphalt Wearing Course, Culvert Wingwall, Guardrail"
                        className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <datalist id="dlp-component-suggestions">
                        {COMMON_ROAD_COMPONENTS.map(comp => (
                          <option key={comp} value={comp} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Estimated Quantity / Dimensions */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-qty" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Estimated Distress Dimensions / Quantity
                      </label>
                      <input
                        id="dlp-form-qty"
                        type="text"
                        value={formQuantity}
                        onChange={(e) => setFormQuantity(e.target.value)}
                        placeholder="e.g. 150 m², 45m length, 35mm depth"
                        className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span className="text-[9.5px] text-slate-400">Units:</span>
                        {QUANTITY_UNIT_CHIPS.map(unit => (
                          <button
                            key={unit}
                            type="button"
                            onClick={() => setFormQuantity(prev => (prev.trim() ? `${prev.trim()} ${unit}` : unit))}
                            className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950 text-slate-600 dark:text-slate-300 rounded text-[10px] font-mono cursor-pointer"
                          >
                            +{unit}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Estimated Cost (ETB) */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-cost" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Estimated Rectification Cost (ETB)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-400">ETB</span>
                        <input
                          id="dlp-form-cost"
                          type="number"
                          min="0"
                          value={formCostEtb}
                          onChange={(e) => setFormCostEtb(e.target.value === '' ? '' : Number(e.target.value))}
                          placeholder="e.g. 85000"
                          className="w-full pl-12 pr-3 py-1.5 bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      {typeof formCostEtb === 'number' && formCostEtb > 0 && (
                        <p className="text-[10px] font-mono font-bold text-purple-600 dark:text-purple-400">
                          Formatted Liability: ETB {formCostEtb.toLocaleString()}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* SECTION 3: INSPECTION, REMEDIAL METHOD & TIMELINE */}
                <div id="dlp-sec-assignment" className="space-y-3 bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[10.5px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 pb-1 border-b border-slate-100 dark:border-slate-800">
                    <Wrench className="w-3.5 h-3.5" />
                    3. Inspection Details, Remedial Specification &amp; Assignment
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Reporter Name */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-reporter" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Reported / Inspected By
                      </label>
                      <div className="relative">
                        <UserIcon className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          id="dlp-form-reporter"
                          type="text"
                          value={formReporter}
                          onChange={(e) => setFormReporter(e.target.value)}
                          placeholder="Resident Engineer / Inspector Name"
                          className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    {/* Inspection Timestamp */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-timestamp" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Inspection Timestamp
                      </label>
                      <input
                        id="dlp-form-timestamp"
                        type="datetime-local"
                        value={formTimestamp}
                        onChange={(e) => setFormTimestamp(e.target.value)}
                        className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Inspection Method */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-method" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Inspection Method
                      </label>
                      <select
                        id="dlp-form-method"
                        value={formInspectionMethod}
                        onChange={(e) => setFormInspectionMethod(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                      >
                        {INSPECTION_METHODS.map(im => (
                          <option key={im} value={im}>{im}</option>
                        ))}
                      </select>
                    </div>

                    {/* Assigned Contractor Representative */}
                    <div className="space-y-1">
                      <label htmlFor="dlp-form-contractor-rep" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Assigned Contractor Representative / Team
                      </label>
                      <div className="relative">
                        <Building className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          id="dlp-form-contractor-rep"
                          type="text"
                          value={formContractorRep}
                          onChange={(e) => setFormContractorRep(e.target.value)}
                          placeholder={project.contractor || 'Contractor Project Manager / Site Focal'}
                          className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Target Deadline */}
                  <div className="space-y-1">
                    <label htmlFor="dlp-form-deadline" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                      Target Rectification Deadline Date
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="dlp-form-deadline"
                        type="date"
                        value={formDeadline}
                        onChange={(e) => setFormDeadline(e.target.value)}
                        className="flex-1 min-w-[180px] px-3 py-1.5 bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <div className="flex items-center gap-1">
                        {[7, 14, 30].map(days => (
                          <button
                            key={days}
                            type="button"
                            onClick={() => applyDeadlineOffset(days)}
                            className="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950 border border-slate-200 dark:border-slate-700 rounded-xl text-[11px] font-mono font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                          >
                            +{days}d
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Remedial Specification */}
                  <div className="space-y-1">
                    <label htmlFor="dlp-form-remedial" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                      Prescribed Remedial Procedure &amp; Technical Specification
                    </label>
                    <textarea
                      id="dlp-form-remedial"
                      rows={2}
                      value={formRemedialAction}
                      onChange={(e) => setFormRemedialAction(e.target.value)}
                      placeholder="e.g. Saw-cut, cold-mill 50mm wearing course, apply tack coat and replace with hot asphalt overlay..."
                      className="w-full bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 px-3 py-2 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                    />
                  </div>

                  {/* General Site Remarks / Field Notes */}
                  <div className="space-y-1">
                    <label htmlFor="dlp-form-remarks" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                      General Site Remarks / Safety &amp; Traffic Control Notes
                    </label>
                    <textarea
                      id="dlp-form-remarks"
                      rows={2}
                      value={formRemarks}
                      onChange={(e) => setFormRemarks(e.target.value)}
                      placeholder="e.g. Temporary warning cones placed; monitor expansion during heavy rainy season or coordinate lane closure..."
                      className="w-full bg-slate-50 dark:bg-slate-850 border border-slate-300 dark:border-slate-700 px-3 py-2 rounded-xl text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                    />
                  </div>
                </div>

                {/* SECTION 4: PHOTO EVIDENCE (BEFORE & AFTER) */}
                <div id="dlp-sec-photos" className="space-y-3 bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[10.5px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center justify-between gap-1.5 pb-1 border-b border-slate-100 dark:border-slate-800 flex-wrap">
                    <span className="flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5" />
                      4. Photographic Evidence &amp; Rectification Verification
                    </span>
                    <span className="text-[10px] font-normal text-slate-400 normal-case">
                      Auto-compressed for fast cloud sync
                    </span>
                  </div>

                  {photoError && (
                    <div className="p-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 dark:text-rose-300 text-xs font-medium">
                      {photoError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Before Photo */}
                    <div className="space-y-1">
                      <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Initial Distress Photo (Before)
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-50 dark:bg-slate-850 border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition cursor-pointer">
                          <Camera className="w-4 h-4 text-emerald-600" />
                          <span>{formPhotoUrl ? 'Change Photo' : 'Upload Distress Photo'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handlePhotoUpload(e, false)}
                            className="hidden"
                          />
                        </label>
                        {formPhotoUrl && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewPhoto({
                                  title: formTitle || 'Distress Photo Preview',
                                  beforeUrl: formPhotoUrl,
                                  afterUrl: formAfterPhotoUrl || undefined,
                                  mode: 'before'
                                })
                              }
                              className="cursor-pointer rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700"
                              title="Preview distress photo"
                            >
                              <img src={formPhotoUrl} alt="Before" className="w-10 h-10 object-cover" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setFormPhotoUrl('')}
                              className="text-xs text-rose-600 hover:underline cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* After Photo (Rectification) */}
                    <div className="space-y-1">
                      <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                        Rectification Verification Photo (After)
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-50 dark:bg-slate-850 border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition cursor-pointer">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>{formAfterPhotoUrl ? 'Change Photo' : 'Upload After Photo'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handlePhotoUpload(e, true)}
                            className="hidden"
                          />
                        </label>
                        {formAfterPhotoUrl && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewPhoto({
                                  title: formTitle || 'Rectification Photo Preview',
                                  beforeUrl: formPhotoUrl || undefined,
                                  afterUrl: formAfterPhotoUrl,
                                  mode: formPhotoUrl ? 'compare' : 'after'
                                })
                              }
                              className="cursor-pointer rounded-lg overflow-hidden border border-emerald-300 dark:border-emerald-700"
                              title="Preview rectified photo"
                            >
                              <img src={formAfterPhotoUrl} alt="After" className="w-10 h-10 object-cover" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setFormAfterPhotoUrl('')}
                              className="text-xs text-rose-600 hover:underline cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* SECTION 5: CLOSURE & SIGN-OFF (IF RECTIFIED OR CLOSED) */}
                {(formStatus === 'Rectified' || formStatus === 'Closed') && (
                  <div id="dlp-sec-closure" className="space-y-3 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 sm:p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/40">
                    <div className="text-[10.5px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 pb-1 border-b border-emerald-200 dark:border-emerald-900/40">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      5. Rectification Verification &amp; Resident Engineer Sign-Off
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor="dlp-form-rectified-at" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                            Rectified Date
                          </label>
                          <button
                            type="button"
                            onClick={() => setFormRectifiedAt(todayIso)}
                            className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                          >
                            Use Today
                          </button>
                        </div>
                        <input
                          id="dlp-form-rectified-at"
                          type="date"
                          value={formRectifiedAt}
                          onChange={(e) => setFormRectifiedAt(e.target.value)}
                          className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="dlp-form-rectified-by" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                          Rectified By (Contractor Team / Engineer)
                        </label>
                        <input
                          id="dlp-form-rectified-by"
                          type="text"
                          value={formRectifiedBy}
                          onChange={(e) => setFormRectifiedBy(e.target.value)}
                          placeholder="Contractor Project Manager or Lead Engineer"
                          className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label htmlFor="dlp-form-closure-remarks" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                          Closure Verification Remarks
                        </label>
                        <input
                          id="dlp-form-closure-remarks"
                          type="text"
                          value={formClosureRemarks}
                          onChange={(e) => setFormClosureRemarks(e.target.value)}
                          placeholder="e.g. Joint inspection verified asphalt surface smoothness and compaction."
                          className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor="dlp-form-signoff" className="text-xs font-extrabold text-slate-800 dark:text-slate-200 block">
                            Resident Engineer Sign-Off Name
                          </label>
                          {(currentUserObj?.fullName || currentUserObj?.username) && (
                            <button
                              type="button"
                              onClick={() => setFormClosureSignOffBy(currentUserObj?.fullName || currentUserObj?.username || '')}
                              className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                            >
                              Use My Name
                            </button>
                          )}
                        </div>
                        <input
                          id="dlp-form-signoff"
                          type="text"
                          value={formClosureSignOffBy}
                          onChange={(e) => setFormClosureSignOffBy(e.target.value)}
                          placeholder="e.g. Eng. Dawit Kebede (Resident Engineer)"
                          className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Submit / Action button bar */}
                <div className="pt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => {
                      resetForm(false);
                      setActiveTab('list');
                    }}
                    className="px-4 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  {activeTab === 'add' && (
                    <button
                      type="button"
                      disabled={isSubmitting || (!formDesc.trim() && !formTitle.trim())}
                      onClick={() => saveDefectRecord(true)}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                      title="Save this defect and immediately prepare the form for the next location"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Save &amp; Log Another</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isSubmitting || (!formDesc.trim() && !formTitle.trim())}
                    className={`px-5 py-2 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5 active:scale-95 disabled:opacity-50 ${
                      activeTab === 'edit'
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {activeTab === 'edit' ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    <span>{activeTab === 'edit' ? 'Save Changes to Defect' : 'Register Defect Record'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* TAB 4: DLP CONFIGURATION SETTINGS */}
            {activeTab === 'settings' && (
              <div className="max-w-xl mx-auto bg-slate-50 dark:bg-slate-800/30 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-200 dark:border-slate-700">
                  <Settings className="w-4 h-4 text-emerald-600" />
                  <h3 className="text-xs sm:text-sm font-black uppercase text-slate-900 dark:text-white">
                    Configure Defect Liability Period (DLP) Dates & Target
                  </h3>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="space-y-1">
                    <label className="font-mono font-bold text-slate-700 dark:text-slate-300 block">
                      ASSIGN DLP START DATE
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="date"
                        value={editDlpStartDate}
                        onChange={(e) => setEditDlpStartDate(e.target.value)}
                        className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-1.5 rounded-xl font-mono text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setEditDlpStartDate(new Date().toISOString().split('T')[0])}
                        className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        Today
                      </button>
                      {project.completionDate && (
                        <button
                          type="button"
                          onClick={() => setEditDlpStartDate(project.completionDate || '')}
                          className="px-3 py-1.5 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          Use Comp Date
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="font-mono font-bold text-slate-700 dark:text-slate-300 block">
                      DLP DURATION (CALENDAR DAYS)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={editDlpDays}
                      onChange={(e) => setEditDlpDays(Math.max(0, parseInt(e.target.value) || 0))}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-1.5 rounded-xl font-mono font-bold text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <div className="flex gap-1.5 pt-1">
                      {[365, 730, 1095, 548].map(d => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setEditDlpDays(d)}
                          className={`text-[10px] font-mono px-2 py-1 rounded-lg border cursor-pointer ${
                            editDlpDays === d
                              ? 'bg-emerald-600 text-white border-emerald-600 font-bold'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          {d} Days
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Live DLP Target Expiry Preview */}
                  {(() => {
                    const previewStart = parseLocalDate(editDlpStartDate) || dlpInfo.startDate;
                    const previewEnd = addDaysToDate(previewStart, editDlpDays);
                    const previewExpired = previewEnd.getTime() < now.getTime();
                    return (
                      <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">Projected Target Expiry Date</span>
                          <span className="text-xs font-mono font-black text-slate-900 dark:text-white">
                            {formatShortDateStr(previewStart)} → {formatShortDateStr(previewEnd)} ({editDlpDays} Days)
                          </span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          previewExpired
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        }`}>
                          {previewExpired ? 'Expired / FAC Window' : 'Active Window'}
                        </span>
                      </div>
                    );
                  })()}

                  {project.status !== 'Completed' && project.status !== 'Completed and Closed' && (
                    <div className="p-3 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 rounded-xl space-y-1">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={markLifecycleCompleted}
                          onChange={(e) => setMarkLifecycleCompleted(e.target.checked)}
                          className="rounded text-emerald-600 w-4 h-4 cursor-pointer"
                        />
                        <span className="font-bold text-blue-950 dark:text-blue-200">
                          Transition Project Lifecycle to "Completed"
                        </span>
                      </label>
                      <p className="text-[10px] text-blue-800 dark:text-blue-300 pl-6">
                        Automatically stops elapsed contract duration count at 100% and activates DLP countdown.
                      </p>
                    </div>
                  )}
                </div>

                <div className="pt-2 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setActiveTab('list')}
                    className="px-3 py-1.5 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveSettings}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-xs"
                  >
                    Save DLP Settings
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Photo Zoom / Before-After Comparison Modal */}
          {previewPhoto && (
            <div 
              onClick={() => setPreviewPhoto(null)}
              className="fixed inset-0 z-60 bg-black/90 flex items-center justify-center p-4 cursor-pointer"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative max-w-5xl w-full max-h-[88vh] bg-slate-900 rounded-2xl overflow-hidden p-3 sm:p-4 border border-slate-700 space-y-3 cursor-default"
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-white">
                      {previewPhoto.title || 'Inspection Photo Evidence'}
                    </span>
                    {previewPhoto.beforeUrl && previewPhoto.afterUrl && (
                      <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-lg text-[10.5px] font-bold">
                        <button
                          type="button"
                          onClick={() => setPreviewPhoto(prev => (prev ? { ...prev, mode: 'before' } : null))}
                          className={`px-2.5 py-1 rounded cursor-pointer transition ${
                            previewPhoto.mode === 'before' ? 'bg-rose-600 text-white' : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          Before (Distress)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewPhoto(prev => (prev ? { ...prev, mode: 'after' } : null))}
                          className={`px-2.5 py-1 rounded cursor-pointer transition ${
                            previewPhoto.mode === 'after' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          After (Rectified)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewPhoto(prev => (prev ? { ...prev, mode: 'compare' } : null))}
                          className={`px-2.5 py-1 rounded cursor-pointer transition ${
                            previewPhoto.mode === 'compare' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          Side-by-Side
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewPhoto(null)}
                    aria-label="Close photo preview"
                    className="p-1.5 bg-black/70 hover:bg-black text-white rounded-full transition cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {previewPhoto.mode === 'compare' && previewPhoto.beforeUrl && previewPhoto.afterUrl ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="text-[10px] font-mono uppercase text-rose-300 font-bold block">Before: Initial Distress</span>
                      <img src={previewPhoto.beforeUrl} alt="Before Distress" className="w-full max-h-[68vh] object-contain rounded-lg bg-black" />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] font-mono uppercase text-emerald-300 font-bold block">After: Verified Rectification</span>
                      <img src={previewPhoto.afterUrl} alt="After Rectification" className="w-full max-h-[68vh] object-contain rounded-lg bg-black" />
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-center">
                    <img
                      src={previewPhoto.mode === 'after' ? (previewPhoto.afterUrl || previewPhoto.beforeUrl) : (previewPhoto.beforeUrl || previewPhoto.afterUrl)}
                      alt="Inspection Photo Evidence"
                      className="max-w-full max-h-[72vh] object-contain rounded-lg"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Modal Footer */}
          <div className="p-3 bg-slate-100 dark:bg-slate-850 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-2xs font-mono text-slate-500 dark:text-slate-400 flex-wrap gap-2">
            <span>Ethiopian Roads Administration PMIS • Defect Liability Period Register</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportDlpCsv}
                className="flex items-center gap-1 px-3 py-1 bg-slate-700 hover:bg-slate-800 text-white rounded-lg font-bold text-2xs transition cursor-pointer shadow-2xs"
              >
                <Download className="w-3 h-3" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadDlpReport}
                className="flex items-center gap-1 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-2xs transition cursor-pointer shadow-2xs"
              >
                <Download className="w-3 h-3" />
                <span>Download Report (PDF)</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-800 dark:text-slate-200 rounded-lg font-bold cursor-pointer transition text-2xs"
              >
                Close
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
