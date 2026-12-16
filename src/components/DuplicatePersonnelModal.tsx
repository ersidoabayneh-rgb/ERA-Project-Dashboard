import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Users, X } from 'lucide-react';
import { ConsultantPersonnel } from '../types';

interface DuplicatePersonnelModalProps {
  pendingDuplicateMatches: ConsultantPersonnel[] | null;
  onClose: () => void;
  onSelectExisting: (matchedP: ConsultantPersonnel) => void;
  onCreateNew: () => void;
}

export const DuplicatePersonnelModal: React.FC<DuplicatePersonnelModalProps> = ({
  pendingDuplicateMatches,
  onClose,
  onSelectExisting,
  onCreateNew
}) => {
  if (!pendingDuplicateMatches || pendingDuplicateMatches.length === 0) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-3xl p-6 w-full max-w-lg shadow-2xl my-8 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-amber-100 dark:border-amber-900/40 pb-3">
            <h3 className="text-sm font-black text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <Users className="w-5 h-5 text-amber-600" />
              Similar Staff Name Detected in System
            </h3>
            <button
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              We found personnel records with matching or similar names (Name, Father Name, Grand Father Name) already registered in the system database. Please select an existing personnel record to assign without ID duplication, or create a new unique personnel record.
            </p>

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {pendingDuplicateMatches.map((matchedP) => (
                <div
                  key={matchedP.id || matchedP.personId}
                  className="p-3 bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-2xl flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white text-xs">
                      {matchedP.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                      Position: <strong>{matchedP.position}</strong> • ID: <strong className="text-indigo-600">{matchedP.personId || 'PERS-ID-NEW'}</strong>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Assigned: {matchedP.assignmentDate || 'N/A'} • Status: {matchedP.status}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectExisting(matchedP)}
                    className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs shrink-0 cursor-pointer"
                  >
                    Select &amp; Assign Existing ID
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onCreateNew}
              className="px-4 py-2 text-xs font-bold text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-xl transition cursor-pointer"
            >
              Create as New Unique Person (No Duplication of ID)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 rounded-xl transition cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
