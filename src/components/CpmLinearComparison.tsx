import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  CheckCircle,
  AlertTriangle,
  ShieldCheck,
  ArrowRight,
  Layers,
  Network
} from 'lucide-react';
import { Project } from '../types';

interface CpmLinearComparisonProps {
  project: Project;
}

export default function CpmLinearComparison({ project }: CpmLinearComparisonProps) {
  const [activeAnalysisMode, setActiveAnalysisMode] = useState<'sync' | 'stacking' | 'verdict'>('sync');

  // Extract core project variables safely
  const projectLength = useMemo(() => project.lengthKm || 65, [project.lengthKm]);
  const activities = useMemo(() => project.workProgram || [], [project.workProgram]);
  const linear = useMemo(() => project.linear || { subgrade: [], capping: [], subbase: [], basecourse: [], asphalt: [] }, [project.linear]);

  // Compute spatial progress sums from linear segments
  const spatialProgress = useMemo(() => {
    const subgradeSum = (linear.subgrade || []).reduce((sum, s) => sum + (s.exec || 0), 0);
    const cappingSum = (linear.capping || []).reduce((sum, s) => sum + (s.exec || 0), 0);
    const subbaseSum = (linear.subbase || []).reduce((sum, s) => sum + (s.exec || 0), 0);
    const basecourseSum = (linear.basecourse || []).reduce((sum, s) => sum + (s.exec || 0), 0);
    const dbmSum = (linear.dbm || []).reduce((sum, s) => sum + (s.exec || 0), 0);
    const asphaltSum = (linear.asphalt || []).reduce((sum, s) => sum + (s.exec || 0), 0);

    return {
      subgrade: { km: subgradeSum, pct: (subgradeSum / projectLength) * 100 },
      capping: { km: cappingSum, pct: (cappingSum / projectLength) * 100 },
      subbase: { km: subbaseSum, pct: (subbaseSum / projectLength) * 100 },
      basecourse: { km: basecourseSum, pct: (basecourseSum / projectLength) * 100 },
      dbm: { km: dbmSum, pct: (dbmSum / projectLength) * 100 },
      asphalt: { km: asphaltSum, pct: (asphaltSum / projectLength) * 100 }
    };
  }, [linear, projectLength]);

  // Extract CPM status matching
  const cpmStats = useMemo(() => {
    const maxEft = activities.reduce((max, a) => (a.eft || 0) > max ? a.eft || 0 : max, 0);
    const criticalList = activities.filter(a => a.critical);
    
    // Find matching activities for specific pavement layers
    const findActByKeywords = (keywords: string[]) => {
      return activities.find(a => 
        keywords.some(k => a.name.toLowerCase().includes(k) || a.id.toLowerCase() === k)
      );
    };

    return {
      totalDurationDays: maxEft || activities.reduce((sum, a) => sum + (a.duration || 0), 0),
      criticalCount: criticalList.length,
      activityCount: activities.length,
      subgradeAct: findActByKeywords(['subgrade', 'site clearance', 'earthwork', 'excavation', 'b', 'c']),
      cappingAct: findActByKeywords(['capping', 'embankment']),
      subbaseAct: findActByKeywords(['subbase', 'sub-base', 'e']),
      basecourseAct: findActByKeywords(['basecourse', 'base course', 'road base', 'f']),
      dbmAct: findActByKeywords(['dbm', 'dense bituminous', 'macadam', 'binder course']),
      asphaltAct: findActByKeywords(['asphalt', 'paving', 'bituminous', 'surfacing', 'g'])
    };
  }, [activities]);

  // Stacking Gradient Check (Sequential Civil Engineering consistency check)
  // Subgrade >= Capping >= Subbase >= Base Course >= DBM >= Asphalt
  const stackingAudit = useMemo(() => {
    const { subgrade, capping, subbase, basecourse, dbm, asphalt } = spatialProgress;
    
    const reports: { layerName: string; condition: boolean; details: string }[] = [];
    let anomaliesCount = 0;

    // Check 1: Subgrade vs Capping (or Sub-base if capping is disabled)
    if (project.hasCappingLayer !== false) {
      const subgradeVsCapping = subgrade.pct >= capping.pct - 0.05; // 0.05 tolerance margin
      reports.push({
        layerName: 'Capping vs Sub-Grade',
        condition: subgradeVsCapping,
        details: subgradeVsCapping 
          ? `Pass: Sub-Grade excavations (${subgrade.pct.toFixed(2)}%) physically exceed capping layer deployment (${capping.pct.toFixed(2)}%).`
          : `Anomalous: Capping layers exceed excavated Sub-Grade. Implies either incorrect reporting stations or out-of-sequence earthworks overlay.`
      });
      if (!subgradeVsCapping) anomaliesCount++;
  
      // Check 2: Capping vs Sub-base
      const cappingVsSubbase = capping.pct >= subbase.pct - 0.05;
      reports.push({
        layerName: 'Sub-Base vs Capping',
        condition: cappingVsSubbase,
        details: cappingVsSubbase
          ? `Pass: Capping layer coverage (${capping.pct.toFixed(2)}%) accommodates Sub-Base laying (${subbase.pct.toFixed(2)}%).`
          : `Anomalous: Sub-Base works report a higher footprint than Capping. Check structural foundation coherence.`
      });
      if (!cappingVsSubbase) anomaliesCount++;
    } else {
      // Direct Subgrade to Sub-Base check
      const subgradeVsSubbase = subgrade.pct >= subbase.pct - 0.05;
      reports.push({
        layerName: 'Sub-Base vs Sub-Grade',
        condition: subgradeVsSubbase,
        details: subgradeVsSubbase
          ? `Pass: Sub-Grade coverage (${subgrade.pct.toFixed(2)}%) accommodates Sub-Base laying (${subbase.pct.toFixed(2)}%).`
          : `Anomalous: Sub-Base works report a higher footprint than Sub-Grade. Check structural foundation coherence.`
      });
      if (!subgradeVsSubbase) anomaliesCount++;
    }

    // Check 3: Sub-base vs Base course
    const subbaseVsBasecourse = subbase.pct >= basecourse.pct - 0.05;
    reports.push({
      layerName: 'Base Course vs Sub-Base',
      condition: subbaseVsBasecourse,
      details: subbaseVsBasecourse
        ? `Pass: Structural base course overlays stay within the Sub-Base cushion boundaries.`
        : `Anomalous: Road Base course reported completed on sections with missing Subbase support.`
    });
    if (!subbaseVsBasecourse) anomaliesCount++;

    // Check 4: Base course vs DBM vs Asphalt
    if (project.hasDbmLayer) {
      const basecourseVsDbm = basecourse.pct >= dbm.pct - 0.05;
      reports.push({
        layerName: 'DBM vs Base Course',
        condition: basecourseVsDbm,
        details: basecourseVsDbm
          ? `Pass: DBM binder coverage (${dbm.pct.toFixed(2)}%) sits within prepared Base-Course (${basecourse.pct.toFixed(2)}%).`
          : `Anomalous: DBM (Dense Bituminous Macadam) reported on segments lacking completed Base-Course support.`
      });
      if (!basecourseVsDbm) anomaliesCount++;

      const dbmVsAsphalt = dbm.pct >= asphalt.pct - 0.05;
      reports.push({
        layerName: 'Asphalt vs DBM',
        condition: dbmVsAsphalt,
        details: dbmVsAsphalt
          ? `Pass: Final Asphalt concrete surfacing aligns on top of prepared DBM layer.`
          : `Anomalous: Asphalt concrete poured on segments lacking completed DBM binder support.`
      });
      if (!dbmVsAsphalt) anomaliesCount++;
    } else {
      const basecourseVsAsphalt = basecourse.pct >= asphalt.pct - 0.05;
      reports.push({
        layerName: 'Asphalt vs Base Course',
        condition: basecourseVsAsphalt,
        details: basecourseVsAsphalt
          ? `Pass: Final Bituminous surfacing aligns nicely on top of prepared Base course tiers.`
          : `Anomalous: Asphalt concrete poured on road segments lacking completed Base-Course support.`
      });
      if (!basecourseVsAsphalt) anomaliesCount++;
    }

    const continuityPercentage = Math.max(0, 100 - (anomaliesCount * 25));

    return {
      reports,
      anomaliesCount,
      continuityPercentage,
      status: anomaliesCount === 0 ? 'Pristine Sequence' : anomaliesCount <= 1 ? 'Mild Sequencing Slippage' : 'Critical Out-of-Sequence Overlay'
    };
  }, [spatialProgress]);

  // Integrated Alignment score
  // Compares how well physical speed of segment clearing matches target timeline CPM
  const integratedVerdict = useMemo(() => {
    const overallProgress = project.physicalProgress || 0;
    const { asphalt, subgrade } = spatialProgress;
    
    // Check if CPM project calculations exist
    const hasCpm = activities.length > 0;
    const isAsphaltCritical = cpmStats.asphaltAct?.critical || false;
    
    let verdictTitle = '';
    let verdictText = '';
    let advice = '';
    let riskLevel: 'low' | 'medium' | 'high' = 'low';

    if (!hasCpm) {
      verdictTitle = 'Incomplete Schedule Integration';
      verdictText = 'CPM Schedule activities are currently unpopulated or missing. Spatial progress is moving independently of logical network paths.';
      advice = 'Navigate to the Work Program CPM view and click "Load Sample CPM" or upload a scheduling ledger file to establish project logic paths.';
      riskLevel = 'medium';
    } else if (isAsphaltCritical && asphalt.pct < overallProgress - 15) {
      verdictTitle = 'Critical Path Spatial Lag (High Risk)';
      verdictText = `The final Asphalt concrete paving is designated as a Critical Activity in the CPM path, but physical spatial execution is at only ${asphalt.pct.toFixed(2)}% compared to the overall project progress rate (${overallProgress}%).`;
      advice = 'Pavement laying squads must mobilize additional crews to key open segments (such as Km 10 - Km 20) to prevent CPM project delay. Final asphalt is pacing behind sub-layer excavation subgrades.';
      riskLevel = 'high';
    } else if (subgrade.pct < 40 && overallProgress > 30) {
      verdictTitle = 'Foundation Clearance Chokepoint';
      verdictText = `Excavations are highly constrained spatially at ${subgrade.pct.toFixed(2)}%. Even if CPM floats show buffer, subsequent base levels are compressed into a narrow physical pipeline.`;
      advice = 'Accelerate site clearance and basic earthworks ahead of structures. Open up at least 8 Km of continuous corridor.';
      riskLevel = 'medium';
    } else {
      verdictTitle = 'Synchronized Schedulers Conformance';
      verdictText = `CPM sequence graphs and spatial highway elevations are converging optimally. Physical structural continuity is maintained across the ${projectLength} Km project corridor.`;
      advice = 'Continue standard progress logs. Ensure that quarry crusher aggregates stockpiles keep a 2.5-week reserve margin to protect asphalt paving speed.';
      riskLevel = 'low';
    }

    return {
      title: verdictTitle,
      text: verdictText,
      advice,
      riskLevel
    };
  }, [project.physicalProgress, spatialProgress, activities.length, cpmStats, projectLength]);

  // Map tiers for visualization
  const mappingTiers = [
    {
      id: 'subgrade',
      label: 'Sub-Grade',
      color: 'from-amber-800 to-amber-700',
      textClr: 'text-amber-800 dark:text-amber-400',
      progress: spatialProgress.subgrade,
      cpmAct: cpmStats.subgradeAct
    },
    ...(project.hasCappingLayer !== false ? [{
      id: 'capping',
      label: 'Capping Layers',
      color: 'from-yellow-700 to-yellow-600',
      textClr: 'text-yellow-700 dark:text-yellow-450',
      progress: spatialProgress.capping,
      cpmAct: cpmStats.cappingAct
    }] : []),
    {
      id: 'subbase',
      label: 'Sub-Base',
      color: 'from-zinc-500 to-zinc-400',
      textClr: 'text-zinc-650 dark:text-zinc-350',
      progress: spatialProgress.subbase,
      cpmAct: cpmStats.subbaseAct
    },
    {
      id: 'basecourse',
      label: 'Base-Course',
      color: 'from-slate-500 to-slate-400',
      textClr: 'text-slate-600 dark:text-slate-300',
      progress: spatialProgress.basecourse,
      cpmAct: cpmStats.basecourseAct
    },
    ...(project.hasDbmLayer ? [{
      id: 'dbm',
      label: 'DBM (Dense Bituminous Macadam)',
      color: 'from-teal-800 to-teal-700',
      textClr: 'text-teal-800 dark:text-teal-400',
      progress: spatialProgress.dbm,
      cpmAct: cpmStats.dbmAct
    }] : []),
    {
      id: 'asphalt',
      label: 'Asphalt Concrete (AC)',
      color: 'from-indigo-950 to-indigo-900',
      textClr: 'text-indigo-950 dark:text-indigo-400',
      progress: spatialProgress.asphalt,
      cpmAct: cpmStats.asphaltAct
    }
  ];

  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl shadow-sm text-xs p-5 space-y-4">
      {/* Structural Methodology Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700/60 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-500" />
            <span>CPM Schedule vs. Linear Pavement Synchronization</span>
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Compares logical CPM network paths with continuous physical highway layer execution.
          </p>
        </div>

        {/* View Toggle Panel */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setActiveAnalysisMode('sync')}
            className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
              activeAnalysisMode === 'sync'
                ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Layer Sync
          </button>
          <button
            type="button"
            onClick={() => setActiveAnalysisMode('stacking')}
            className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
              activeAnalysisMode === 'stacking'
                ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Stacking Audit
          </button>
          <button
            type="button"
            onClick={() => setActiveAnalysisMode('verdict')}
            className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
              activeAnalysisMode === 'verdict'
                ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Synergy Verdict
          </button>
        </div>
      </div>

      {/* Summary comparison statistics dashboard */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700/60 text-slate-700 dark:text-slate-200">
          <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block tracking-wider">CPM Schedule Length</span>
          <p className="text-base font-black font-mono mt-0.5 text-blue-600 dark:text-blue-400">
            {cpmStats.totalDurationDays} <span className="text-[10px] font-extrabold">days</span>
          </p>
          <span className="text-[9.5px] text-slate-500 dark:text-slate-400 block mt-1">From {cpmStats.activityCount} schedule activities</span>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700/60 text-slate-700 dark:text-slate-200">
          <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block tracking-wider">Linear Physical Run</span>
          <p className="text-base font-black font-mono mt-0.5 text-slate-800 dark:text-slate-100">
            {projectLength ? projectLength.toFixed(2) : '65.00'} <span className="text-[10px] font-extrabold">Km corridor</span>
          </p>
          <span className="text-[9.5px] text-slate-500 dark:text-slate-400 block mt-1">Cross-section pavement profile</span>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700/60 text-slate-700 dark:text-slate-200">
          <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block tracking-wider">Pavement Stacking Health</span>
          <p className={`text-base font-black font-mono mt-0.5 ${
            stackingAudit.anomaliesCount === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
          }`}>
            {stackingAudit.continuityPercentage}% <span className="text-[10px] font-extrabold">Coherent</span>
          </p>
          <span className="text-[9.5px] text-slate-500 dark:text-slate-400 block mt-1">Detected sequence exceptions: {stackingAudit.anomaliesCount}</span>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700/60 text-slate-700 dark:text-slate-200">
          <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block tracking-wider">Critical Path Constraints</span>
          <p className="text-base font-black font-mono mt-0.5 text-rose-600 dark:text-rose-400">
            {cpmStats.criticalCount} <span className="text-[10px] font-extrabold">zero-float nodes</span>
          </p>
          <span className="text-[9.5px] text-slate-500 dark:text-slate-400 block mt-1">Asphalt Paving Critical Status: {cpmStats.asphaltAct?.critical ? 'YES' : 'NO'}</span>
        </div>
      </div>

      {/* Main Analysis display panel content switching */}
      <AnimatePresence mode="wait">
        {activeAnalysisMode === 'sync' && (
          <motion.div
            key="sync"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.15 }}
            className="space-y-4"
          >
            {/* Side-by-side synchronization stack */}
            <div className="border border-slate-200 dark:border-slate-700/60 rounded-xl overflow-hidden shadow-xs divide-y divide-slate-100 dark:divide-slate-700/60">
              {/* Table header */}
              <div className="hidden sm:grid grid-cols-12 gap-3 p-3 bg-slate-50 dark:bg-slate-950/40 text-[10px] font-bold text-slate-500 dark:text-slate-400 tracking-wider uppercase">
                <div className="col-span-3">Elevation Layer</div>
                <div className="col-span-5 text-center">Spatial Physical Progress (Km completed)</div>
                <div className="col-span-4 pl-3">Matching CPM Path Activity</div>
              </div>

              {/* Tiers rows mapping */}
              {mappingTiers.map((tier) => {
                const isCritical = tier.cpmAct?.critical;
                const hasMatch = !!tier.cpmAct;
                return (
                  <div key={tier.id} className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-3.5 items-center hover:bg-slate-50/50 dark:hover:bg-slate-900/20 transition-colors">
                    
                    {/* Column 1: Layer Name */}
                    <div className="col-span-1 sm:col-span-3 flex items-center gap-2">
                      <span className={`w-3 h-3 bg-gradient-to-r ${tier.color} rounded-sm shrink-0 border border-slate-300/20`} />
                      <div>
                        <span className="font-extrabold text-slate-800 dark:text-slate-100 block">{tier.label}</span>
                        <span className="text-[10px] text-slate-400 font-mono">Tier Position: {tier.id}</span>
                      </div>
                    </div>

                    {/* Column 2: Linear Spatial Progress Bar */}
                    <div className="col-span-1 sm:col-span-5 space-y-1">
                      <div className="flex justify-between items-center text-[10px]">
                        <span className="font-bold text-slate-600 dark:text-slate-300">
                          {tier.progress.km.toFixed(2)} Km of {projectLength} Km
                        </span>
                        <span className="font-mono font-black text-blue-600 dark:text-blue-400">
                          {tier.progress.pct.toFixed(2)}%
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-900 rounded-full overflow-hidden border border-slate-200/50 dark:border-slate-700">
                        <motion.div
                          initial={{ width: 0 }}
                          whileInView={{ width: `${tier.progress.pct}%` }}
                          viewport={{ once: true }}
                          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                          className={`h-full bg-gradient-to-r ${tier.color} rounded-full`}
                        />
                      </div>
                    </div>

                    {/* Column 3: Matching CPM status */}
                    <div className="col-span-1 sm:col-span-4 pl-0 sm:pl-3 border-l-0 sm:border-l border-slate-200 dark:border-slate-700/70 py-1 space-y-1">
                      {hasMatch ? (
                        <div className="flex items-center gap-2">
                          <span className={`w-6 h-6 shrink-0 flex items-center justify-center font-black font-mono text-[10px] rounded-lg tracking-tight ${
                            isCritical 
                              ? 'bg-rose-500/10 border border-rose-500/35 text-rose-500' 
                              : 'bg-blue-500/10 border border-blue-500/35 text-blue-600 dark:text-blue-400'
                          }`}>
                            {tier.cpmAct?.id}
                          </span>
                          <div className="leading-tight shrink truncate">
                            <span className="font-bold text-slate-700 dark:text-slate-200 block truncate" title={tier.cpmAct?.name}>
                              {tier.cpmAct?.name}
                            </span>
                            <span className="text-[9.5px] text-slate-400 font-mono flex items-center gap-1 mt-0.5">
                              Duration: <strong className="text-slate-600 dark:text-slate-300 font-bold">{tier.cpmAct?.duration}d</strong> · 
                              Float: <strong className={`font-black ${isCritical ? 'text-rose-500' : 'text-amber-500'}`}>{tier.cpmAct?.float}d</strong>
                              {isCritical && (
                                <span className="bg-red-500/10 text-red-500 px-1 py-0.5 rounded font-black text-[8px] tracking-wider">CRITICAL</span>
                              )}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-400 italic">
                          No direct matching schedule node found in project ledger variables.
                        </div>
                      )}
                    </div>

                  </div>
                );
              })}
            </div>
          </motion.div>
        )}

        {activeAnalysisMode === 'stacking' && (
          <motion.div
            key="stacking"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.15 }}
            className="space-y-4"
          >
            {/* Audit compliance results card deck */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-slate-700 dark:text-slate-200">
              {stackingAudit.reports.map((rpt, rIdx) => (
                <div 
                  key={rIdx} 
                  className={`p-3.5 rounded-xl border flex gap-3 items-start transition-shadow hover:shadow-xs ${
                    rpt.condition 
                      ? 'bg-emerald-500/5 dark:bg-emerald-950/10 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-300' 
                      : 'bg-rose-500/5 dark:bg-rose-950/10 border-rose-200 dark:border-rose-900 text-rose-950 dark:text-rose-300'
                  }`}
                >
                  <div className="mt-0.5">
                    {rpt.condition ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                    )}
                  </div>
                  <div className="space-y-0.5 leading-snug">
                    <span className="font-bold text-[11px] block text-slate-800 dark:text-slate-100">{rpt.layerName} Audit</span>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-[10.5px]">
                      {rpt.details}
                    </p>
                    <div className="flex items-center gap-1.5 pt-1 text-[10px] uppercase tracking-wider font-bold">
                      <span className={`inline-flex items-center gap-1 ${rpt.condition ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        {rpt.condition ? <CheckCircle className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                        {rpt.condition ? 'Layer Stacking Approved' : 'Structural Sequence Warning'}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Core physical schematic visualization */}
            <div className="bg-slate-50 dark:bg-slate-900 p-4 border border-slate-200 dark:border-slate-700/60 rounded-xl space-y-2.5">
              <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block tracking-wider">
                Elevation Cross-Section Stacking Profile
              </span>
              <div className="space-y-1.5 pt-1">
                {mappingTiers.map((tier) => (
                  <div key={tier.id} className="flex items-center gap-2 text-[10px]">
                    <span className="w-28 text-slate-600 dark:text-slate-300 truncate font-bold text-right pr-2">{tier.label}:</span>
                    <div className="flex-1 h-3.5 bg-slate-200 dark:bg-slate-800 rounded-sm overflow-hidden border border-slate-300/30 relative">
                      <motion.div
                        initial={{ width: 0 }}
                        whileInView={{ width: `${tier.progress.pct}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                        className={`h-full bg-gradient-to-r ${tier.color}`}
                      />
                      <span className="absolute inset-0 flex justify-end pr-2 text-[9px] font-bold text-white drop-shadow items-center font-mono tabular-nums">
                        {tier.progress.pct.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

          </motion.div>
        )}

        {activeAnalysisMode === 'verdict' && (
          <motion.div
            key="verdict"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.15 }}
            className="space-y-4"
          >
            {/* Comparative verdict panel layout */}
            <div className="p-4 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-4 text-slate-800 dark:text-slate-100">
              <div className="flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-700/60 pb-2.5">
                <div className={`p-1.5 rounded-lg shrink-0 ${
                  integratedVerdict.riskLevel === 'high' 
                    ? 'bg-rose-500/10 text-rose-500' 
                    : integratedVerdict.riskLevel === 'medium'
                      ? 'bg-amber-500/10 text-amber-500'
                      : 'bg-emerald-500/10 text-emerald-500'
                }`}>
                  <Network className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-black uppercase text-slate-500 dark:text-slate-400">Integrated Scheduler Verdict</h4>
                  <span className="text-sm font-black text-slate-900 dark:text-white block mt-0.5">
                    {integratedVerdict.title}
                  </span>
                </div>
              </div>

              {/* Textual analysis explanation */}
              <p className="leading-relaxed text-[11px] text-slate-600 dark:text-slate-300">
                {integratedVerdict.text}
              </p>

              {/* Action advice block */}
              <div className="p-3 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700/60 space-y-1.5 text-slate-700 dark:text-slate-200">
                <span className="text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-1 font-mono">
                  <ArrowRight className="w-3.5 h-3.5" />
                  Engineering Action Advisory
                </span>
                <p className="text-[10.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {integratedVerdict.advice}
                </p>
              </div>

              {/* Cross-methodology comparison metrics checklist */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1 text-[10.5px]">
                <div className="bg-white dark:bg-slate-800 p-3 rounded-lg border border-slate-200 dark:border-slate-700/60 space-y-2">
                  <span className="font-bold border-b border-slate-200 dark:border-slate-700/60 pb-1.5 block text-slate-800 dark:text-slate-200">Critical Path Method (CPM) Scope</span>
                  <ul className="space-y-1.5 list-disc list-inside text-slate-600 dark:text-slate-400 leading-normal">
                    <li>Dynamic logical path networking (AON nodes)</li>
                    <li>Calculates critical activities (Zero-float bottlenecks)</li>
                    <li>Models temporal dependency relationships &amp; lags</li>
                    <li><strong>Best For:</strong> Time milestones, sub-contractors queues, legal extension of time (EoT) audits.</li>
                  </ul>
                </div>
                <div className="bg-white dark:bg-slate-800 p-3 rounded-lg border border-slate-200 dark:border-slate-700/60 space-y-2">
                  <span className="font-bold border-b border-slate-200 dark:border-slate-700/60 pb-1.5 block text-slate-800 dark:text-slate-200">Linear Scheduling Method (LSM) Scope</span>
                  <ul className="space-y-1.5 list-disc list-inside text-slate-600 dark:text-slate-400 leading-normal">
                    <li>Segmental chainage mapping over geographic corridor</li>
                    <li>Maps elevational working height dependencies</li>
                    <li>Tracks physical rates of production (Km completed)</li>
                    <li><strong>Best For:</strong> Horizontal assets (highways, pipelines), resource corridor distribution.</li>
                  </ul>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
