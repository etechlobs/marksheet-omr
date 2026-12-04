import { useState } from 'react';
import { Printer, X } from 'lucide-react';
import type { AcademicClass, AcademicSubject } from '../types.ts';

interface SampleOmrModalProps {
  open: boolean;
  onClose: () => void;
  assignedClass: AcademicClass;
  assignedSubject: AcademicSubject;
}

export function SampleOmrModal({
  open,
  onClose,
  assignedClass,
  assignedSubject,
}: SampleOmrModalProps) {
  const [questionCount, setQuestionCount] = useState<number>(20);
  const [examTitle, setExamTitle] = useState<string>('MCQ Assessment');

  if (!open) return null;

  const questions = Array.from({ length: questionCount }, (_, idx) => idx + 1);
  const half = Math.ceil(questions.length / 2);
  const leftCol = questions.slice(0, half);
  const rightCol = questions.slice(half);

  const handlePrintSheet = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl overflow-hidden my-auto">
        <div className="no-print flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Printable 1-Page OMR Bubble Sheet
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {assignedClass} · {assignedSubject} · 4 Options (A, B, C, D)
            </p>
          </div>
          <div className="flex items-center gap-3">
            <select
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              <option value={10}>10 MCQs</option>
              <option value={15}>15 MCQs</option>
              <option value={20}>20 MCQs</option>
              <option value={30}>30 MCQs</option>
            </select>
            <input
              type="text"
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              placeholder="Exam Title"
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 w-40"
            />
            <button
              type="button"
              onClick={handlePrintSheet}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Sheet
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable 1-Page OMR Sheet */}
        <div className="p-8 bg-white text-slate-900">
          <div className="border-2 border-slate-900 p-6 rounded-sm">
            <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4 mb-5">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900 uppercase">
                  {examTitle || 'MCQ Answer Sheet'}
                </h2>
                <p className="text-sm font-medium text-slate-700 mt-1">
                  Class: <span className="font-bold">{assignedClass}</span> &nbsp;|&nbsp; Subject:{' '}
                  <span className="font-bold">{assignedSubject}</span>
                </p>
              </div>
              <div className="text-right text-xs text-slate-600">
                <p className="font-semibold text-slate-900">Instructions</p>
                <p>Fill bubble completely with dark pen OR mark a clear tick (✓).</p>
                <p>Total Questions: {questionCount}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6 mb-6 pb-5 border-b border-slate-300">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
                  Student Name (Optional)
                </label>
                <div className="h-9 border-b border-slate-800" />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
                  Roll Number (Required)
                </label>
                <div className="grid grid-cols-6 gap-1.5 h-9">
                  {[0, 1, 2, 3, 4, 5].map((box) => (
                    <div key={box} className="border border-slate-800 rounded-xs" />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-8">
              {[leftCol, rightCol].map((col, colIndex) => (
                <div key={colIndex} className="space-y-2.5">
                  <div className="grid grid-cols-[44px_1fr] items-center text-xs font-bold text-slate-700 pb-1 border-b border-slate-300">
                    <span>Q#</span>
                    <div className="grid grid-cols-4 text-center">
                      <span>A</span>
                      <span>B</span>
                      <span>C</span>
                      <span>D</span>
                    </div>
                  </div>
                  {col.map((qNum) => (
                    <div
                      key={qNum}
                      className="grid grid-cols-[44px_1fr] items-center py-0.5"
                    >
                      <span className="font-mono text-sm font-semibold text-slate-800 tabular-nums">
                        {String(qNum).padStart(2, '0')}.
                      </span>
                      <div className="grid grid-cols-4 justify-items-center">
                        {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                          <span
                            key={opt}
                            className="w-6 h-6 rounded-full border-2 border-slate-800 flex items-center justify-center text-[11px] font-semibold text-slate-700"
                          >
                            {opt}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
