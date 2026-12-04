import { useState } from 'react';
import { Check, X, AlertTriangle, RefreshCw } from 'lucide-react';
import type { StudentMarkOption, StudentResultRecord } from '../types.ts';
import { getStudentAttemptStats } from '../utils/image.ts';

interface SheetInspectorModalProps {
  result: StudentResultRecord | null;
  onClose: () => void;
  onRescan?: (resultId: string) => Promise<void>;
  onOverrideAnswer?: (
    resultId: string,
    questionNumber: number,
    studentOption: StudentMarkOption
  ) => Promise<void>;
}

const INSPECT_OPTIONS: Array<{ value: StudentMarkOption; label: string }> = [
  { value: 'A', label: 'A' },
  { value: 'B', label: 'B' },
  { value: 'C', label: 'C' },
  { value: 'D', label: 'D' },
  { value: 'BLANK', label: 'Blank' },
];

export function SheetInspectorModal({
  result,
  onClose,
  onRescan,
  onOverrideAnswer,
}: SheetInspectorModalProps) {
  const [rescanning, setRescanning] = useState(false);
  const [savingQ, setSavingQ] = useState<number | null>(null);

  if (!result) return null;
  const stats = getStudentAttemptStats(result);

  const handleRescan = async () => {
    if (!onRescan || rescanning) return;
    setRescanning(true);
    try {
      await onRescan(result.id);
    } finally {
      setRescanning(false);
    }
  };

  const handleSelectOption = async (questionNumber: number, opt: StudentMarkOption) => {
    if (!onOverrideAnswer || savingQ === questionNumber) return;
    setSavingQ(questionNumber);
    try {
      await onOverrideAnswer(result.id, questionNumber, opt);
    } finally {
      setSavingQ(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl overflow-hidden my-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Roll No: <span className="font-mono">{result.rollNumber}</span>
              {result.studentName ? ` · ${result.studentName}` : ''}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {result.assignedClass} · {result.assignedSubject} · Score: {result.obtainedMarks} /{' '}
              {result.totalQuestions} · Solved: {stats.attemptedCount} · Left:{' '}
              {stats.unattemptedCount} ({result.correctCount} Correct · {stats.wrongCount} Wrong ·{' '}
              {result.remarks})
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onRescan && result.paperImage && (
              <button
                type="button"
                disabled={rescanning}
                onClick={handleRescan}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-slate-300 hover:bg-blue-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${rescanning ? 'animate-spin' : ''}`} />
                {rescanning ? 'Re-scanning...' : 'Re-scan Sheet'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer"
              aria-label="Close inspector"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 max-h-[78vh] overflow-y-auto">
          {/* Left: Uploaded Paper Photograph */}
          <div className="p-5 bg-slate-100 flex items-center justify-center">
            {result.paperImage ? (
              <img
                src={result.paperImage}
                alt={`Scanned paper for roll ${result.rollNumber}`}
                referrerPolicy="no-referrer"
                className="max-h-[65vh] w-auto rounded-lg border border-slate-300 object-contain bg-white"
              />
            ) : (
              <p className="text-xs text-slate-500">Paper image not stored.</p>
            )}
          </div>

          {/* Right: Question-by-Question Comparison */}
          <div className="p-5 overflow-y-auto max-h-[68vh]">
            {onOverrideAnswer && (
              <p className="text-[11px] text-slate-500 mb-3">
                Click any option (A, B, C, D, or Blank) to manually correct a mark if needed.
              </p>
            )}
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="py-2 px-2">Q#</th>
                  <th className="py-2 px-2">Student Mark</th>
                  <th className="py-2 px-2">Key</th>
                  <th className="py-2 px-2 text-right">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.answers.map((ans) => (
                  <tr key={ans.questionNumber} className="hover:bg-slate-50">
                    <td className="py-2 px-2 font-mono font-semibold text-slate-700 tabular-nums">
                      Q{ans.questionNumber}
                    </td>
                    <td className="py-2 px-2">
                      {onOverrideAnswer ? (
                        <div className="inline-flex items-center gap-1 flex-wrap">
                          {INSPECT_OPTIONS.map((opt) => {
                            const active = ans.studentOption === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={savingQ === ans.questionNumber}
                                onClick={() => handleSelectOption(ans.questionNumber, opt.value)}
                                className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-semibold border transition-colors cursor-pointer ${
                                  active
                                    ? opt.value === 'BLANK'
                                      ? 'bg-slate-700 text-white border-slate-700'
                                      : ans.isCorrect
                                        ? 'bg-emerald-700 text-white border-emerald-700'
                                        : 'bg-red-700 text-white border-red-700'
                                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="font-mono font-semibold text-slate-900">
                          {ans.studentOption}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 font-mono font-semibold text-blue-700">
                      {ans.correctOption}
                    </td>
                    <td className="py-2 px-2 text-right">
                      {ans.isCorrect ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <Check className="w-3.5 h-3.5" />
                          +1
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                          {ans.studentOption === 'MULTIPLE' ? (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          ) : (
                            <X className="w-3.5 h-3.5" />
                          )}
                          0
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
