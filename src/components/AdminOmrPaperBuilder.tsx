import { useState } from 'react';
import { Plus, Printer, Trash2 } from 'lucide-react';
import {
  ACADEMIC_CLASSES,
  ACADEMIC_SUBJECTS,
  type AcademicClass,
  type AcademicSubject,
  type OptionLetter,
} from '../types.ts';
import { CLASS_LABELS, SUBJECT_LABELS, type Language } from '../i18n.ts';

interface AdminOmrPaperBuilderProps {
  lang: Language;
}

interface McqQuestion {
  id: number;
  prompt: string;
  options: Record<OptionLetter, string>;
  correctOption: OptionLetter;
}

type BuilderMode = 'omr-sheet' | 'question-paper' | 'answer-key-sheet';

export function AdminOmrPaperBuilder({ lang }: AdminOmrPaperBuilderProps) {
  const [mode, setMode] = useState<BuilderMode>('omr-sheet');
  const [schoolName, setSchoolName] = useState('Model Science College & School');
  const [examTitle, setExamTitle] = useState('Monthly MCQ Assessment');
  const [selectedClass, setSelectedClass] = useState<AcademicClass>('9th Class');
  const [selectedSubject, setSelectedSubject] = useState<AcademicSubject>('Physics');
  const [timeAllowed, setTimeAllowed] = useState('30 Minutes');
  const [omrCount, setOmrCount] = useState<number>(20);

  const [questions, setQuestions] = useState<McqQuestion[]>([
    {
      id: 1,
      prompt: 'The SI unit of force is:',
      options: { A: 'Joule', B: 'Newton', C: 'Watt', D: 'Pascal' },
      correctOption: 'B',
    },
    {
      id: 2,
      prompt: 'Which instrument is used to measure electric current?',
      options: { A: 'Voltmeter', B: 'Barometer', C: 'Ammeter', D: 'Thermometer' },
      correctOption: 'C',
    },
  ]);

  const addQuestion = () => {
    const nextId = questions.length > 0 ? Math.max(...questions.map((q) => q.id)) + 1 : 1;
    setQuestions((prev) => [
      ...prev,
      {
        id: nextId,
        prompt: '',
        options: { A: '', B: '', C: '', D: '' },
        correctOption: 'A',
      },
    ]);
  };

  const removeQuestion = (id: number) => {
    setQuestions((prev) =>
      prev
        .filter((q) => q.id !== id)
        .map((q, index) => ({ ...q, id: index + 1 }))
    );
  };

  const updateQuestion = (id: number, patch: Partial<McqQuestion>) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, ...patch } : q))
    );
  };

  const updateOptionText = (id: number, opt: OptionLetter, value: string) => {
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === id ? { ...q, options: { ...q.options, [opt]: value } } : q
      )
    );
  };

  const activeCount = mode === 'omr-sheet' ? omrCount : Math.max(1, questions.length);
  const bubbleNumbers = Array.from({ length: activeCount }, (_, i) => i + 1);
  const splitIdx = Math.ceil(bubbleNumbers.length / 2);
  const leftBubbles = bubbleNumbers.slice(0, splitIdx);
  const rightBubbles = bubbleNumbers.slice(splitIdx);

  return (
    <div className="mt-6 space-y-6">
      {/* Configuration & Question Editor (Hidden on Print) */}
      <section className="no-print bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {lang === 'ur'
                ? 'OMR شیٹ اور پیپر میکر'
                : 'OMR Bubble Sheet & Question Paper Maker'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {lang === 'ur'
                ? 'کسی بھی کلاس اور سبجیکٹ کے لیے 1 پیج کی OMR ببل شیٹ، سوالنامہ، یا بھری ہوئی انسر کی پرنٹ کریں۔'
                : 'Design and print 1-page OMR bubble sheets, MCQ question papers, and pre-filled Answer Keys for any class and subject.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {lang === 'ur' ? 'پرنٹ / PDF محفوظ کریں' : 'Print / Save PDF'}
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center gap-2 p-1 bg-slate-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setMode('omr-sheet')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'omr-sheet'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'ur' ? '1 پیج OMR ببل شیٹ' : '1-Page OMR Bubble Sheet'}
          </button>
          <button
            type="button"
            onClick={() => setMode('question-paper')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'question-paper'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'ur' ? 'سوالنامہ (Question Paper)' : 'MCQ Question Paper'}
          </button>
          <button
            type="button"
            onClick={() => setMode('answer-key-sheet')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'answer-key-sheet'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'ur' ? 'بھری ہوئی انسر کی شیٹ' : 'Filled Answer Key Sheet'}
          </button>
        </div>

        {/* Paper Header Settings */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {lang === 'ur' ? 'ادارے / سکول کا نام' : 'School / Academy Name'}
            </label>
            <input
              type="text"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {lang === 'ur' ? 'امتحان کا نام' : 'Exam Title'}
            </label>
            <input
              type="text"
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {lang === 'ur' ? 'کلاس' : 'Class'}
            </label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value as AcademicClass)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              {ACADEMIC_CLASSES.map((cls) => (
                <option key={cls} value={cls}>
                  {CLASS_LABELS[cls][lang]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {lang === 'ur' ? 'سبجیکٹ' : 'Subject'}
            </label>
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value as AcademicSubject)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              {ACADEMIC_SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  {SUBJECT_LABELS[subj][lang]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Mode-specific Controls */}
        {mode === 'omr-sheet' ? (
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'ur' ? 'کل ایم سی کیوز کی تعداد' : 'Total MCQs on 1 Page'}
              </label>
              <select
                value={omrCount}
                onChange={(e) => setOmrCount(Number(e.target.value))}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                <option value={10}>10 MCQs</option>
                <option value={15}>15 MCQs</option>
                <option value={20}>20 MCQs</option>
                <option value={30}>30 MCQs</option>
                <option value={40}>40 MCQs</option>
                <option value={50}>50 MCQs</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'ur' ? 'مقررہ وقت' : 'Time Allowed'}
              </label>
              <input
                type="text"
                value={timeAllowed}
                onChange={(e) => setTimeAllowed(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 w-36"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4 pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                {lang === 'ur'
                  ? `سوالات (${questions.length})`
                  : `MCQ Questions (${questions.length})`}
              </span>
              <button
                type="button"
                onClick={addQuestion}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {lang === 'ur' ? 'نیا سوال شامل کریں' : 'Add Question'}
              </button>
            </div>

            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {questions.map((q) => (
                <div
                  key={q.id}
                  className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-bold text-slate-700 tabular-nums shrink-0">
                      Q{q.id}.
                    </span>
                    <input
                      type="text"
                      value={q.prompt}
                      onChange={(e) => updateQuestion(q.id, { prompt: e.target.value })}
                      placeholder="Enter question statement..."
                      className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => removeQuestion(q.id)}
                      className="p-1.5 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                      title="Remove question"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                      <div key={opt} className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateQuestion(q.id, { correctOption: opt })}
                          title="Set as correct Answer Key option"
                          className={`w-6 h-6 rounded-full text-[11px] font-bold shrink-0 cursor-pointer ${
                            q.correctOption === opt
                              ? 'bg-emerald-700 text-white'
                              : 'bg-white border border-slate-300 text-slate-700'
                          }`}
                        >
                          {opt}
                        </button>
                        <input
                          type="text"
                          value={q.options[opt]}
                          onChange={(e) => updateOptionText(q.id, opt, e.target.value)}
                          placeholder={`Option ${opt}`}
                          className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* LIVE PRINTABLE PREVIEW */}
      <section dir="ltr" className="bg-white border border-slate-200 rounded-xl p-6 sm:p-10">
        {mode === 'question-paper' ? (
          <div className="max-w-3xl mx-auto text-slate-900">
            <div className="border-b-2 border-slate-900 pb-4 mb-6 text-center">
              <h2 className="text-xl font-bold uppercase tracking-tight">{schoolName}</h2>
              <p className="text-sm font-semibold mt-1">{examTitle}</p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-xs font-medium text-slate-700">
                <span>Class: {selectedClass}</span>
                <span>·</span>
                <span>Subject: {selectedSubject}</span>
                <span>·</span>
                <span>Total Marks: {questions.length}</span>
                <span>·</span>
                <span>Time: {timeAllowed}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6 mb-6 pb-4 border-b border-slate-300 text-xs">
              <div>
                <span className="font-semibold">Student Name:</span> _____________________________
              </div>
              <div>
                <span className="font-semibold">Roll Number:</span> _____________________________
              </div>
            </div>

            <div className="space-y-5">
              {questions.map((q) => (
                <div key={q.id} className="text-sm">
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono mr-2 tabular-nums">Q{q.id}.</span>
                    {q.prompt || '(Question text)'}
                  </p>
                  <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-3 pl-6 text-xs text-slate-800">
                    <div>
                      <span className="font-bold mr-1">(A)</span>
                      {q.options.A || '—'}
                    </div>
                    <div>
                      <span className="font-bold mr-1">(B)</span>
                      {q.options.B || '—'}
                    </div>
                    <div>
                      <span className="font-bold mr-1">(C)</span>
                      {q.options.C || '—'}
                    </div>
                    <div>
                      <span className="font-bold mr-1">(D)</span>
                      {q.options.D || '—'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* 1-Page OMR Bubble Sheet OR Filled Answer Key Sheet */
          <div className="max-w-3xl mx-auto border-2 border-slate-900 p-6 text-slate-900">
            <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4 mb-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  {schoolName}
                </p>
                <h2 className="text-xl font-bold uppercase tracking-tight mt-0.5">
                  {mode === 'answer-key-sheet' ? `${examTitle} — ANSWER KEY` : examTitle}
                </h2>
                <p className="text-sm font-medium text-slate-700 mt-1">
                  Class: <span className="font-bold">{selectedClass}</span> &nbsp;|&nbsp; Subject:{' '}
                  <span className="font-bold">{selectedSubject}</span>
                </p>
              </div>
              <div className="text-right text-xs text-slate-600">
                <p className="font-semibold text-slate-900">
                  {mode === 'answer-key-sheet' ? 'Master Answer Key' : 'OMR Bubble Sheet'}
                </p>
                <p>Total MCQs: {activeCount}</p>
                <p>Time: {timeAllowed}</p>
              </div>
            </div>

            {mode !== 'answer-key-sheet' && (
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
            )}

            <div className="grid grid-cols-2 gap-8">
              {[leftBubbles, rightBubbles].map((col, colIndex) => (
                <div key={colIndex} className="space-y-2">
                  <div className="grid grid-cols-[44px_1fr] items-center text-xs font-bold text-slate-700 pb-1 border-b border-slate-300">
                    <span>Q#</span>
                    <div className="grid grid-cols-4 text-center">
                      <span>A</span>
                      <span>B</span>
                      <span>C</span>
                      <span>D</span>
                    </div>
                  </div>
                  {col.map((qNum) => {
                    const matchedQ = questions.find((item) => item.id === qNum);
                    const filledOpt =
                      mode === 'answer-key-sheet' ? matchedQ?.correctOption : undefined;

                    return (
                      <div
                        key={qNum}
                        className="grid grid-cols-[44px_1fr] items-center py-0.5"
                      >
                        <span className="font-mono text-sm font-semibold text-slate-800 tabular-nums">
                          {String(qNum).padStart(2, '0')}.
                        </span>
                        <div className="grid grid-cols-4 justify-items-center">
                          {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                            const isFilled = filledOpt === opt;
                            return (
                              <span
                                key={opt}
                                className={`w-6 h-6 rounded-full border-2 border-slate-800 flex items-center justify-center text-[11px] font-semibold ${
                                  isFilled
                                    ? 'bg-slate-900 text-white'
                                    : 'text-slate-700 bg-white'
                                }`}
                              >
                                {opt}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
