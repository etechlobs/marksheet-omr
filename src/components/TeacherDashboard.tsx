import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { auth } from '../firebase.ts';
import {
  applyRescanToResultInFirestore,
  createExamRecord,
  createStudentResultRecord,
  deleteExamWithResults,
  deleteStudentResultAndRenumber,
  overrideStudentAnswerInFirestore,
  subscribeExamResults,
  subscribeTeacherExams,
  updateExamAnswerKeyAndRescore,
  updateStudentResultMetadata,
} from '../services/firestoreService.ts';
import type {
  AnswerKeyEntry,
  AuthUser,
  ExamRecord,
  OptionLetter,
  QuestionComparison,
  StudentMarkOption,
  StudentResultRecord,
} from '../types.ts';
import { CLASS_LABELS, SUBJECT_LABELS, UI_TEXT, type Language } from '../i18n.ts';
import {
  compressDataUrlForFirestore,
  exportResultsToCsv,
  fileToSheetImages,
  getStudentAttemptStats,
  isSupportedSheetFile,
} from '../utils/image.ts';
import { SampleOmrModal } from './SampleOmrModal.tsx';
import { SheetInspectorModal } from './SheetInspectorModal.tsx';

interface TeacherDashboardProps {
  user: AuthUser;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  onSignOut: () => void;
}

interface ExamWithCount extends ExamRecord {
  gradedCount?: number;
}

type TeacherView = 'grade' | 'create-key';

export function TeacherDashboard({
  user,
  lang,
  onChangeLang,
  onSignOut,
}: TeacherDashboardProps) {
  const t = UI_TEXT[lang];
  const isRtl = lang === 'ur';

  const [view, setView] = useState<TeacherView>('grade');
  const [exams, setExams] = useState<ExamWithCount[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [results, setResults] = useState<StudentResultRecord[]>([]);
  const [loadingExams, setLoadingExams] = useState(true);
  const [loadingResults, setLoadingResults] = useState(false);

  // New Exam / Answer Key builder state
  const [examTitle, setExamTitle] = useState(
    `${user.assignedSubject ?? 'Exam'} Test (${new Date().toLocaleDateString()})`
  );
  const [answerKeyImage, setAnswerKeyImage] = useState<string | null>(null);
  const [draftKey, setDraftKey] = useState<AnswerKeyEntry[]>([]);
  const [scanningKey, setScanningKey] = useState(false);
  const [savingExam, setSavingExam] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keySavedBanner, setKeySavedBanner] = useState<string | null>(null);
  const [quickKeyText, setQuickKeyText] = useState('');

  // Batch Student Grading state
  const [batchProgress, setBatchProgress] = useState<{
    total: number;
    current: number;
    successCount: number;
    errors: Array<{ fileName: string; message: string }>;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [generalError, setGeneralError] = useState<string | null>(null);

  // Modals
  const [sampleModalOpen, setSampleModalOpen] = useState(false);
  const [inspectedResult, setInspectedResult] = useState<StudentResultRecord | null>(null);
  const [showKeyDrawer, setShowKeyDrawer] = useState(false);
  const [rescanningAll, setRescanningAll] = useState(false);

  const keyInputRef = useRef<HTMLInputElement | null>(null);
  const batchInputRef = useRef<HTMLInputElement | null>(null);

  const assignedClass = user.assignedClass!;
  const assignedSubject = user.assignedSubject!;

  useEffect(() => {
    setLoadingExams(true);
    const unsub = subscribeTeacherExams(
      user.id,
      (list) => {
        setExams(list);
        setSelectedExamId((prev) => {
          if (prev && list.some((e) => e.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
        if (list.length === 0) {
          setView('create-key');
        }
        setLoadingExams(false);
      },
      (err) => {
        setGeneralError(err.message);
        setLoadingExams(false);
      }
    );
    return () => unsub();
  }, [user.id]);

  useEffect(() => {
    if (!selectedExamId) {
      setResults([]);
      return;
    }
    setLoadingResults(true);
    const unsub = subscribeExamResults(
      selectedExamId,
      user.id,
      (list) => {
        setResults(list);
        setInspectedResult((prev) =>
          prev ? list.find((r) => r.id === prev.id) ?? null : null
        );
        setLoadingResults(false);
      },
      (err) => {
        setGeneralError(err.message);
        setLoadingResults(false);
      }
    );
    return () => unsub();
  }, [selectedExamId, user.id]);

  const selectedExam = useMemo(
    () => exams.find((e) => e.id === selectedExamId) ?? null,
    [exams, selectedExamId]
  );

  const getFreshToken = useCallback(async () => {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) {
      throw new Error('Authentication session expired. Please sign in again.');
    }
    return idToken;
  }, []);

  // Answer Key Image or PDF Upload & AI Extraction -> Auto-Save & Open Student Paper Upload
  const handleAnswerKeyFile = async (file: File) => {
    setKeyError(null);
    setKeySavedBanner(null);
    setScanningKey(true);
    try {
      const pages = await fileToSheetImages(file, 2000, 0.90);
      if (pages.length === 0) {
        throw new Error('No pages found in the uploaded file.');
      }
      const dataUrl = pages[0].dataUrl;
      setAnswerKeyImage(dataUrl);

      const idToken = await getFreshToken();
      const res = await fetch('/api/teacher/analyze-answer-key', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          image: dataUrl,
          assignedClass,
          assignedSubject,
        }),
      });

      const data = (await res.json()) as {
        analysis?: { answers?: AnswerKeyEntry[] };
        answers?: AnswerKeyEntry[];
        error?: string;
        code?: string;
      };

      const extractedAnswers = data.analysis?.answers ?? data.answers;
      if (!res.ok || !extractedAnswers) {
        setDraftKey([]);
        setKeyError(data.error || 'Failed to read Answer Key.');
        return;
      }

      setDraftKey(extractedAnswers);

      // Automatically save the exam to Cloud Firestore so Step 2 opens immediately
      const autoTitle =
        examTitle.trim() || `${assignedSubject} Test (${new Date().toLocaleDateString()})`;
      const compactKeyImg = await compressDataUrlForFirestore(dataUrl);
      const savedExam = await createExamRecord({
        teacherId: user.id,
        teacherName: user.name,
        assignedClass,
        assignedSubject,
        title: autoTitle,
        answerKeyImage: compactKeyImg,
        answerKey: extractedAnswers,
      });

      setAnswerKeyImage(null);
      setDraftKey([]);
      setExamTitle(`${assignedSubject} Test (${new Date().toLocaleDateString()})`);
      setSelectedExamId(savedExam.id);
      setShowKeyDrawer(true);
      setView('grade');
      setKeySavedBanner(
        lang === 'ur'
          ? `انسر کی (${extractedAnswers.length} سوالات) محفوظ ہو گئی ہے! اب نیچے دیے گئے باکس میں بچوں کے حل شدہ پیپرز اپلوڈ کریں۔`
          : `Answer Key (${extractedAnswers.length} MCQs) saved! Now upload your students' solved MCQ sheets in Step 2 below.`
      );
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setScanningKey(false);
    }
  };

  const retryScanLoadedImage = async () => {
    if (!answerKeyImage) return;
    setKeyError(null);
    setScanningKey(true);
    try {
      const idToken = await getFreshToken();
      const res = await fetch('/api/teacher/analyze-answer-key', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          image: answerKeyImage,
          assignedClass,
          assignedSubject,
        }),
      });
      const data = (await res.json()) as {
        analysis?: { answers?: AnswerKeyEntry[] };
        answers?: AnswerKeyEntry[];
        error?: string;
      };
      const extractedAnswers = data.analysis?.answers ?? data.answers;
      if (!res.ok || !extractedAnswers) {
        setKeyError(data.error || 'Failed to read Answer Key.');
        return;
      }
      setDraftKey(extractedAnswers);

      const autoTitle =
        examTitle.trim() || `${assignedSubject} Test (${new Date().toLocaleDateString()})`;
      const compactKeyImg = await compressDataUrlForFirestore(answerKeyImage);
      const savedExam = await createExamRecord({
        teacherId: user.id,
        teacherName: user.name,
        assignedClass,
        assignedSubject,
        title: autoTitle,
        answerKeyImage: compactKeyImg,
        answerKey: extractedAnswers,
      });

      setAnswerKeyImage(null);
      setDraftKey([]);
      setSelectedExamId(savedExam.id);
      setShowKeyDrawer(true);
      setView('grade');
      setKeySavedBanner(
        lang === 'ur'
          ? `انسر کی (${extractedAnswers.length} سوالات) محفوظ ہو گئی ہے! اب نیچے بچوں کے حل شدہ پیپرز اپلوڈ کریں۔`
          : `Answer Key (${extractedAnswers.length} MCQs) saved! Now upload students' solved papers below.`
      );
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setScanningKey(false);
    }
  };

  const handleApplyQuickKeyText = () => {
    const matches = Array.from(
      quickKeyText.toUpperCase().matchAll(/(?:\d+\s*[:.\-=)]?\s*)?([ABCD])\b/g)
    );
    if (matches.length === 0) {
      setKeyError(
        lang === 'ur'
          ? 'انسر کی لکھنے کا طریقہ: 1:A 2:B 3:C 4:A 5:B'
          : 'Enter answers like: 1:A 2:B 3:C 4:A 5:B (or A B C A B).'
      );
      return;
    }
    setKeyError(null);
    const parsed: AnswerKeyEntry[] = matches.map((m, idx) => ({
      questionNumber: idx + 1,
      correctOption: m[1] as OptionLetter,
      markType: 'manual',
    }));
    setDraftKey(parsed);
  };

  const handleSaveNewExam = async () => {
    setKeyError(null);
    setKeySavedBanner(null);
    const trimmedTitle =
      examTitle.trim() || `${assignedSubject} Test (${new Date().toLocaleDateString()})`;
    if (draftKey.length === 0) {
      setKeyError(
        lang === 'ur'
          ? 'براہ کرم انسر کی اپلوڈ کریں یا سوالات شامل کریں۔'
          : 'Please upload an Answer Key photo or add at least one question.'
      );
      return;
    }

    setSavingExam(true);
    try {
      const compactKeyImg = answerKeyImage
        ? await compressDataUrlForFirestore(answerKeyImage)
        : '';
      const savedExam = await createExamRecord({
        teacherId: user.id,
        teacherName: user.name,
        assignedClass,
        assignedSubject,
        title: trimmedTitle,
        answerKeyImage: compactKeyImg,
        answerKey: draftKey,
      });

      setExamTitle(`${assignedSubject} Test (${new Date().toLocaleDateString()})`);
      setAnswerKeyImage(null);
      setDraftKey([]);
      setSelectedExamId(savedExam.id);
      setShowKeyDrawer(true);
      setView('grade');
      setKeySavedBanner(
        lang === 'ur'
          ? `انسر کی (${savedExam.totalQuestions} سوالات) محفوظ ہو گئی ہے! اب نیچے بچوں کے حل شدہ پیپرز اپلوڈ کریں۔`
          : `Answer Key (${savedExam.totalQuestions} MCQs) saved! Now upload students' solved papers below.`
      );
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Failed to save exam.');
    } finally {
      setSavingExam(false);
    }
  };

  const handleAddManualQuestion = () => {
    const nextNum =
      draftKey.length > 0 ? Math.max(...draftKey.map((q) => q.questionNumber)) + 1 : 1;
    setDraftKey([...draftKey, { questionNumber: nextNum, correctOption: 'A', markType: 'manual' }]);
  };

  const handleRemoveLastQuestion = () => {
    if (draftKey.length === 0) return;
    setDraftKey(draftKey.slice(0, -1));
  };

  const handleUpdateDraftOption = (qNum: number, opt: OptionLetter) => {
    setDraftKey((prev) =>
      prev.map((item) =>
        item.questionNumber === qNum
          ? { ...item, correctOption: opt, markType: 'manual' }
          : item
      )
    );
  };

  // Batch Grade Student Bubble Sheets (Images + Single/Multi-Page PDFs)
  const processStudentBatch = async (files: FileList | File[]) => {
    if (!selectedExam) return;
    const fileArray = Array.from(files).filter(isSupportedSheetFile);
    if (fileArray.length === 0) {
      setGeneralError(
        lang === 'ur'
          ? 'براہ کرم تصویر (JPEG/PNG) یا PDF فائل منتخب کریں۔'
          : 'Please select image files (JPEG/PNG) or PDF files.'
      );
      return;
    }

    setGeneralError(null);
    const errors: Array<{ fileName: string; message: string }> = [];
    const sheetQueue: Array<{ label: string; dataUrl: string }> = [];

    for (const file of fileArray) {
      try {
        const renderedPages = await fileToSheetImages(file, 2000, 0.90);
        sheetQueue.push(...renderedPages);
      } catch (err) {
        errors.push({
          fileName: file.name,
          message: err instanceof Error ? err.message : 'Failed to read file.',
        });
      }
    }

    if (sheetQueue.length === 0) {
      setBatchProgress({
        total: errors.length,
        current: errors.length,
        successCount: 0,
        errors,
      });
      return;
    }

    let successCount = 0;
    let nextSerial =
      results.length > 0 ? Math.max(...results.map((r) => r.serialNumber)) : 0;

    setBatchProgress({
      total: sheetQueue.length,
      current: 0,
      successCount: 0,
      errors: [...errors],
    });

    for (let i = 0; i < sheetQueue.length; i += 1) {
      const sheet = sheetQueue[i];
      setBatchProgress({
        total: sheetQueue.length,
        current: i + 1,
        successCount,
        errors: [...errors],
      });

      try {
        const idToken = await getFreshToken();
        const res = await fetch('/api/teacher/grade-sheet', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            image: sheet.dataUrl,
            assignedClass,
            assignedSubject,
            answerKey: selectedExam.answerKey,
          }),
        });

        const data = (await res.json()) as {
          graded?: {
            studentName: string;
            rollNumber: string;
            detectedSubject: string | null;
            detectedClass: string | null;
            totalQuestions: number;
            attemptedCount: number;
            unattemptedCount: number;
            obtainedMarks: number;
            correctCount: number;
            wrongCount: number;
            remarks: string;
            answers: QuestionComparison[];
          };
          error?: string;
        };

        if (!res.ok || !data.graded) {
          errors.push({
            fileName: sheet.label,
            message: data.error || 'Failed to grade sheet.',
          });
        } else {
          nextSerial += 1;
          const compactPaperImg = await compressDataUrlForFirestore(sheet.dataUrl);
          await createStudentResultRecord({
            exam: selectedExam,
            serialNumber: nextSerial,
            graded: data.graded,
            paperImage: compactPaperImg,
          });
          successCount += 1;
        }
      } catch (err) {
        errors.push({
          fileName: sheet.label,
          message: err instanceof Error ? err.message : 'Upload failed.',
        });
      }
    }

    setBatchProgress({
      total: sheetQueue.length,
      current: sheetQueue.length,
      successCount,
      errors,
    });
  };

  const handleBatchInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processStudentBatch(e.target.files);
      e.target.value = '';
    }
  };

  const handleDropBatch = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processStudentBatch(e.dataTransfer.files);
    }
  };

  const updateResultCell = async (
    resultId: string,
    patch: { studentName?: string; rollNumber?: string; remarks?: string }
  ) => {
    setResults((prev) =>
      prev.map((row) => (row.id === resultId ? { ...row, ...patch } : row))
    );
    try {
      await updateStudentResultMetadata(resultId, patch);
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'Failed to update row.');
    }
  };

  const deleteResultRow = async (resultId: string) => {
    if (!selectedExam) return;
    try {
      await deleteStudentResultAndRenumber(resultId, selectedExam.id, user.id);
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'Failed to delete student row.');
    }
  };

  const deleteSelectedExam = async () => {
    if (!selectedExam) return;
    try {
      await deleteExamWithResults(selectedExam.id, user.id);
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'Failed to delete exam.');
    }
  };

  const updateSavedAnswerKeyOption = async (qNum: number, opt: OptionLetter) => {
    if (!selectedExam) return;
    const updatedKey = selectedExam.answerKey.map((item) =>
      item.questionNumber === qNum
        ? { ...item, correctOption: opt, markType: 'manual' as const }
        : item
    );

    try {
      await updateExamAnswerKeyAndRescore(selectedExam, updatedKey);
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'Failed to update Answer Key.');
    }
  };

  const handleRescanResult = async (resultId: string) => {
    if (!selectedExam) return;
    const target = results.find((r) => r.id === resultId);
    if (!target || !target.paperImage) {
      setGeneralError('Stored sheet image not available for re-scan.');
      return;
    }

    try {
      const idToken = await getFreshToken();
      const res = await fetch('/api/teacher/grade-sheet', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          image: target.paperImage,
          assignedClass,
          assignedSubject,
          answerKey: selectedExam.answerKey,
        }),
      });
      const data = (await res.json()) as {
        graded?: Parameters<typeof applyRescanToResultInFirestore>[1];
        error?: string;
      };
      if (!res.ok || !data.graded) {
        setGeneralError(data.error || 'Failed to re-scan student sheet.');
        return;
      }
      const updated = await applyRescanToResultInFirestore(target, data.graded);
      setInspectedResult((prev) => (prev && prev.id === resultId ? updated : prev));
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'Failed to re-scan student sheet.');
    }
  };

  const handleRescanAll = async () => {
    if (!selectedExam || results.length === 0 || rescanningAll) return;
    setRescanningAll(true);
    setGeneralError(null);
    try {
      for (const row of results) {
        if (!row.paperImage) continue;
        await handleRescanResult(row.id);
      }
    } finally {
      setRescanningAll(false);
    }
  };

  const handleOverrideAnswer = async (
    resultId: string,
    questionNumber: number,
    studentOption: StudentMarkOption
  ) => {
    if (!selectedExam) return;
    const target = results.find((r) => r.id === resultId);
    if (!target) return;

    try {
      const updated = await overrideStudentAnswerInFirestore(
        target,
        selectedExam,
        questionNumber,
        studentOption
      );
      setInspectedResult((prev) => (prev && prev.id === resultId ? updated : prev));
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'Failed to update answer.');
    }
  };

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return results;
    return results.filter(
      (r) =>
        r.studentName.toLowerCase().includes(q) ||
        r.rollNumber.toLowerCase().includes(q) ||
        r.remarks.toLowerCase().includes(q)
    );
  }, [results, searchQuery]);

  const classAverage = useMemo(() => {
    if (results.length === 0) return '—';
    const avg =
      results.reduce((sum, r) => sum + r.obtainedMarks, 0) / results.length;
    return `${avg.toFixed(1)} / ${results[0]?.totalQuestions ?? 0}`;
  }, [results]);

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="flex-1 bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="no-print bg-white border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            {t.brand}
          </span>

          <nav className="hidden md:flex items-center gap-6">
            <button
              type="button"
              onClick={() => setView('grade')}
              className={`text-sm font-medium pb-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'grade'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {lang === 'ur' ? 'پیپر چیکنگ اور رزلٹ لسٹ' : 'Paper Grading & Results'}
            </button>
            <button
              type="button"
              onClick={() => setView('create-key')}
              className={`text-sm font-medium pb-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'create-key'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.newExam}
            </button>
          </nav>

          <button
            type="button"
            onClick={onSignOut}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.signOut}
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Locked Teacher Context Bar */}
        <div className="no-print flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
              <Lock className="w-3.5 h-3.5" />
              <span>
                {t.lockedScope}: {CLASS_LABELS[assignedClass][lang]} ·{' '}
                {SUBJECT_LABELS[assignedSubject][lang]}
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 mt-1">
              {user.name}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'ur'
                ? `آپ صرف ${CLASS_LABELS[assignedClass].ur} کے ${SUBJECT_LABELS[assignedSubject].ur} کے پیپرز اپلوڈ اور چیک کر سکتے ہیں۔`
                : `Restricted strictly to ${assignedClass} · ${assignedSubject} answer keys and student sheets.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {exams.length > 0 && (
              <button
                type="button"
                onClick={() => setView(view === 'grade' ? 'create-key' : 'grade')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {view === 'grade'
                  ? lang === 'ur'
                    ? 'نئی انسر کی اپلوڈ کریں'
                    : '+ New Answer Key'
                  : lang === 'ur'
                    ? 'بچوں کے پیپرز اپلوڈ کریں'
                    : 'Upload Student Papers'}
              </button>
            )}

            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('ur')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === 'ur' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                اردو
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSampleModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {t.printBlankSheet}
            </button>
          </div>
        </div>

        {keySavedBanner && (
          <div className="no-print mt-6 p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span className="font-medium">{keySavedBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setKeySavedBanner(null)}
              className="text-emerald-700 font-semibold hover:underline cursor-pointer shrink-0"
            >
              OK
            </button>
          </div>
        )}

        {generalError && (
          <div className="no-print mt-6 p-3.5 rounded-lg border border-red-200 bg-red-50 text-red-800 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
            <span>{generalError}</span>
          </div>
        )}

        {/* Clear 3-Step Workflow Guide */}
        <div className="no-print mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <button
            type="button"
            onClick={() => setView('create-key')}
            className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
              view === 'create-key'
                ? 'bg-blue-50/70 border-blue-700 text-slate-900'
                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
            }`}
          >
            <span className="font-semibold text-blue-700 block">
              {lang === 'ur' ? 'مرحلہ 1: انسر کی' : 'Step 1: Answer Key'}
            </span>
            <span className="mt-0.5 block">
              {lang === 'ur'
                ? 'سوالات کے درست جوابات (1:A, 2:B...) اپلوڈ یا درج کریں'
                : 'Upload Answer Key photo/PDF or type 1:A 2:B...'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (exams.length > 0) setView('grade');
            }}
            className={`text-left p-3.5 rounded-xl border transition-colors ${
              exams.length > 0 ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
            } ${
              view === 'grade'
                ? 'bg-blue-50/70 border-blue-700 text-slate-900'
                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
            }`}
          >
            <span className="font-semibold text-blue-700 block">
              {lang === 'ur' ? 'مرحلہ 2: بچوں کے پیپرز' : 'Step 2: Student Papers'}
            </span>
            <span className="mt-0.5 block">
              {lang === 'ur'
                ? 'بچوں کے حل شدہ پیپرز کی تصاویر یا PDF اپلوڈ کریں'
                : 'Upload solved student bubble/tick sheets (photos/PDF)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (exams.length > 0) setView('grade');
            }}
            className={`text-left p-3.5 rounded-xl border transition-colors ${
              exams.length > 0 ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
            } bg-white border-slate-200 text-slate-600 hover:border-slate-300`}
          >
            <span className="font-semibold text-blue-700 block">
              {lang === 'ur' ? 'مرحلہ 3: رزلٹ لسٹ' : 'Step 3: Result List'}
            </span>
            <span className="mt-0.5 block">
              {lang === 'ur'
                ? 'تمام طلباء کے نمبر، درست/غلط اور Excel/PDF حاصل کریں'
                : 'View marks, correct/wrong counts & export Excel/PDF'}
            </span>
          </button>
        </div>

        {/* VIEW A: CREATE EXAM & UPLOAD ANSWER KEY PHOTO */}
        {view === 'create-key' && (
          <section className="no-print mt-6 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {t.uploadAnswerKey}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {lang === 'ur'
                    ? '1 پیج کی انسر کی تصویر اپلوڈ کریں (4 آپشنز A, B, C, D — پین سے بھرے ببلز یا ٹک کا نشان)۔'
                    : 'Upload a photo of your 1-page 4-option Answer Key (pen-filled bubbles or tick marks).'}
                </p>
              </div>
              <div className="text-xs font-medium text-slate-600">
                <span>{CLASS_LABELS[assignedClass][lang]}</span>
                <span aria-hidden="true"> · </span>
                <span>{SUBJECT_LABELS[assignedSubject][lang]}</span>
              </div>
            </div>

            {keyError && (
              <div className="mt-5 p-3.5 rounded-lg border border-red-200 bg-red-50 text-red-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{keyError}</span>
                </div>
                {answerKeyImage && (
                  <button
                    type="button"
                    disabled={scanningKey}
                    onClick={retryScanLoadedImage}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {lang === 'ur' ? 'دوبارہ اسکین کریں' : 'Retry Scan'}
                  </button>
                )}
              </div>
            )}

            <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Left: Exam Title & Answer Key Photo Upload */}
              <div className="space-y-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {lang === 'ur' ? 'ٹیسٹ / امتحان کا نام' : 'Exam / Test Title'}
                  </label>
                  <input
                    type="text"
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    placeholder={`e.g. ${assignedSubject} Chapter 1 Monthly Test`}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                  />
                </div>

                <div>
                  <input
                    ref={keyInputRef}
                    type="file"
                    accept="image/*,application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleAnswerKeyFile(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={scanningKey}
                    onClick={() => keyInputRef.current?.click()}
                    className="w-full border-2 border-dashed border-slate-300 hover:border-blue-700 bg-slate-50 hover:bg-blue-50/40 rounded-xl p-6 text-center transition-colors cursor-pointer"
                  >
                    <Upload className="w-7 h-7 text-blue-700 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-900">
                      {scanningKey ? t.analyzingKey : t.uploadAnswerKey}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {lang === 'ur'
                        ? 'تصویر (JPEG, PNG) یا PDF فائل اپلوڈ کریں'
                        : 'Supports JPEG, PNG, camera photos, or PDF'}
                    </p>
                  </button>
                </div>

                {answerKeyImage && (
                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-100">
                    <img
                      src={answerKeyImage}
                      alt="Uploaded Answer Key preview"
                      referrerPolicy="no-referrer"
                      className="w-full max-h-96 object-contain bg-white"
                    />
                  </div>
                )}
              </div>

              {/* Right: Extracted / Editable Answer Key Grid */}
              <div className="flex flex-col justify-between border border-slate-200 rounded-xl p-5 bg-slate-50">
                <div>
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {lang === 'ur' ? 'انسر کی کی تصدیق' : 'Verified Answer Key'}
                      </h3>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {draftKey.length} {lang === 'ur' ? 'سوالات' : 'questions detected'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleAddManualQuestion}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Q
                      </button>
                      {draftKey.length > 0 && (
                        <button
                          type="button"
                          onClick={handleRemoveLastQuestion}
                          className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          -1 Q
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick Text Paste / Entry for Answer Key */}
                  <div className="mt-3 p-3 bg-white border border-slate-200 rounded-lg space-y-2">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      {lang === 'ur'
                        ? 'فوری ٹیکسٹ انٹری (مثلاً: 1:A 2:B 3:C 4:A 5:B)'
                        : 'Quick Paste / Type Key (e.g. 1:A 2:B 3:C 4:A 5:B)'}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={quickKeyText}
                        onChange={(e) => setQuickKeyText(e.target.value)}
                        placeholder="1:A 2:B 3:C 4:A 5:B"
                        className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={handleApplyQuickKeyText}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {lang === 'ur' ? 'سیٹ کریں' : 'Apply'}
                      </button>
                    </div>
                  </div>

                  {scanningKey ? (
                    <div className="py-16 text-center text-sm text-slate-500">
                      {t.analyzingKey}
                    </div>
                  ) : draftKey.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-500">
                      {lang === 'ur'
                        ? 'انسر کی تصویر/PDF اپلوڈ کریں، اوپر ٹیکسٹ لکھ کر سیٹ کریں، یا Add Q دبا کر جوابات شامل کریں۔'
                        : 'Upload an Answer Key photo/PDF, type answers above (1:A 2:B...), or click "Add Q".'}
                    </div>
                  ) : (
                    <div className="mt-4 max-h-96 overflow-y-auto space-y-2 pr-1">
                      {draftKey.map((item) => (
                        <div
                          key={item.questionNumber}
                          className="flex items-center justify-between bg-white border border-slate-200 rounded-lg px-3.5 py-2"
                        >
                          <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                            Q{String(item.questionNumber).padStart(2, '0')}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => handleUpdateDraftOption(item.questionNumber, opt)}
                                className={`w-7 h-7 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                                  item.correctOption === opt
                                    ? 'bg-blue-700 text-white'
                                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-5 mt-5 border-t border-slate-200 flex items-center justify-end gap-3">
                  {exams.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setView('grade')}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={savingExam || scanningKey || draftKey.length === 0}
                    onClick={handleSaveNewExam}
                    className="px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {savingExam ? 'Saving...' : t.saveExam}
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* VIEW B: EXAM GRADING & RESULT REGISTER */}
        {view === 'grade' && (
          <div className="mt-6 space-y-6">
            {loadingExams ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                Loading exams...
              </div>
            ) : !selectedExam ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                <p className="text-sm font-semibold text-slate-800">
                  {lang === 'ur'
                    ? 'ابھی تک کوئی انسر کی موجود نہیں ہے۔'
                    : 'No Answer Key uploaded yet.'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {lang === 'ur'
                    ? 'پیپر چیکنگ شروع کرنے کے لیے پہلے اپنی انسر کی تصویر اپلوڈ کریں۔'
                    : 'Upload your first Answer Key photo to start grading student bubble sheets.'}
                </p>
                <button
                  type="button"
                  onClick={() => setView('create-key')}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t.newExam}
                </button>
              </div>
            ) : (
              <>
                {/* Exam Selector & Batch Upload Controls */}
                <div className="no-print grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Exam Selector Panel */}
                  <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-2">
                        {lang === 'ur' ? 'منتخب امتحان / انسر کی' : 'Selected Exam & Answer Key'}
                      </label>
                      <select
                        value={selectedExam.id}
                        onChange={(e) => setSelectedExamId(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white text-slate-900"
                      >
                        {exams.map((ex) => (
                          <option key={ex.id} value={ex.id}>
                            {ex.title} ({ex.totalQuestions} MCQs)
                          </option>
                        ))}
                      </select>

                      <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                          <span className="text-slate-500 block">{t.totalMcqs}</span>
                          <span className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                            {selectedExam.totalQuestions}
                          </span>
                        </div>
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                          <span className="text-slate-500 block">
                            {lang === 'ur' ? 'چیک شدہ پیپرز' : 'Graded Sheets'}
                          </span>
                          <span className="font-mono text-base font-semibold text-blue-700 tabular-nums">
                            {results.length}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-4 border-t border-slate-200 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowKeyDrawer((prev) => !prev)}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        {showKeyDrawer
                          ? lang === 'ur'
                            ? 'انسر کی چھپائیں'
                            : 'Hide Answer Key'
                          : lang === 'ur'
                            ? 'انسر کی دیکھیں / ترمیم کریں'
                            : 'View / Edit Answer Key'}
                      </button>
                      <button
                        type="button"
                        onClick={deleteSelectedExam}
                        className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                      >
                        {lang === 'ur' ? 'امتحان حذف کریں' : 'Delete Exam'}
                      </button>
                    </div>
                  </div>

                  {/* Batch Student Bubble Sheet Uploader */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDropBatch}
                    className={`lg:col-span-2 bg-white border-2 border-dashed rounded-xl p-6 flex flex-col justify-center items-center text-center transition-colors ${
                      isDragging
                        ? 'border-blue-700 bg-blue-50/40'
                        : 'border-slate-300 hover:border-blue-600'
                    }`}
                  >
                    <input
                      ref={batchInputRef}
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      multiple
                      className="hidden"
                      onChange={handleBatchInputChange}
                    />
                    <Upload className="w-8 h-8 text-blue-700 mb-2" />
                    <h2 className="text-base font-semibold text-slate-900">
                      {lang === 'ur'
                        ? 'مرحلہ 2: بچوں کے حل شدہ پیپرز یہاں اپلوڈ کریں (تصاویر یا PDF)'
                        : 'Step 2: Upload Students’ Solved MCQ Papers (Photos or PDF)'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1 max-w-lg leading-relaxed">
                      {lang === 'ur'
                        ? 'بچوں کے پیپرز کی تصاویر یا PDF فائل (چاہے ایک PDF میں تمام بچوں کے صفحات ہوں) یہاں اپلوڈ کریں۔ سافٹ ویئر ہر صفحے کو الگ سے چیک کر کے لسٹ میں شامل کر دے گا۔'
                        : 'Select or drag multiple student photos or a multi-page PDF. Each page is scanned automatically against the Answer Key and added to the result register.'}
                    </p>
                    <button
                      type="button"
                      disabled={
                        batchProgress !== null && batchProgress.current < batchProgress.total
                      }
                      onClick={() => batchInputRef.current?.click()}
                      className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {lang === 'ur'
                        ? 'بچوں کے پیپرز منتخب کریں (تصاویر / PDF)'
                        : 'Select Solved Student Papers (Photos / PDF)'}
                    </button>

                    {batchProgress && (
                      <div className="mt-4 w-full max-w-lg text-left">
                        <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1.5 tabular-nums">
                          <span>
                            {batchProgress.current < batchProgress.total
                              ? `${t.gradingProgress}: ${batchProgress.current} / ${batchProgress.total}`
                              : `Completed: ${batchProgress.successCount} of ${batchProgress.total} sheets graded`}
                          </span>
                          <span>
                            {Math.round(
                              (batchProgress.current / Math.max(1, batchProgress.total)) * 100
                            )}
                            %
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-700 transition-all"
                            style={{
                              width: `${(batchProgress.current / Math.max(1, batchProgress.total)) * 100}%`,
                            }}
                          />
                        </div>

                        {batchProgress.errors.length > 0 && (
                          <div className="mt-3 p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 space-y-1">
                            {batchProgress.errors.map((err, idx) => (
                              <div key={idx} className="flex items-start gap-2">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                                <span>
                                  <strong>{err.fileName}:</strong> {err.message}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Collapsible Answer Key Editor */}
                {showKeyDrawer && (
                  <div className="no-print bg-white border border-slate-200 rounded-xl p-5">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {lang === 'ur'
                          ? 'موجودہ انسر کی (تبدیل کرنے پر تمام پیپرز خودکار ری چیک ہو جائیں گے)'
                          : 'Active Answer Key (Updating any answer automatically re-scores all student rows)'}
                      </h3>
                    </div>
                    <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                      {selectedExam.answerKey.map((item) => (
                        <div
                          key={item.questionNumber}
                          className="flex items-center justify-between border border-slate-200 rounded-lg px-3 py-2 bg-slate-50"
                        >
                          <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                            Q{item.questionNumber}
                          </span>
                          <div className="flex items-center gap-1">
                            {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  updateSavedAnswerKeyOption(item.questionNumber, opt)
                                }
                                className={`w-6 h-6 rounded-full text-[11px] font-semibold cursor-pointer ${
                                  item.correctOption === opt
                                    ? 'bg-blue-700 text-white'
                                    : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Print-only Official Register Header */}
                <div className="hidden print-only border-b-2 border-slate-900 pb-4 mb-4">
                  <h2 className="text-xl font-bold text-slate-900">{selectedExam.title}</h2>
                  <p className="text-sm text-slate-700 mt-1">
                    Class: {selectedExam.assignedClass} | Subject: {selectedExam.assignedSubject} |
                    Teacher: {user.name} | Total MCQs: {selectedExam.totalQuestions} | Date:{' '}
                    {new Date().toLocaleDateString()}
                  </p>
                </div>

                {/* RESULT LIST TABLE */}
                <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="no-print px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        {lang === 'ur' ? 'طلباء کی رزلٹ لسٹ' : 'Student Result Register'}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {selectedExam.title} · {results.length}{' '}
                        {lang === 'ur' ? 'طلباء' : 'students'} · Average: {classAverage}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={
                            lang === 'ur'
                              ? 'رول نمبر یا نام تلاش کریں...'
                              : 'Search roll no or name...'
                          }
                          className="ps-8 pe-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 w-48 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={results.length === 0 || rescanningAll}
                        onClick={handleRescanAll}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-white border border-slate-300 hover:bg-blue-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${rescanningAll ? 'animate-spin' : ''}`} />
                        {rescanningAll ? t.rescanning : t.rescanAll}
                      </button>

                      <button
                        type="button"
                        disabled={results.length === 0}
                        onClick={() => exportResultsToCsv(selectedExam, results)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {t.exportCsv}
                      </button>

                      <button
                        type="button"
                        disabled={results.length === 0}
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        {t.printList}
                      </button>
                    </div>
                  </div>

                  {loadingResults ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                      Loading results...
                    </div>
                  ) : filteredResults.length === 0 ? (
                    <div className="p-12 text-center">
                      <FileSpreadsheet className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                      <p className="text-sm font-medium text-slate-700">
                        {lang === 'ur'
                          ? 'ابھی تک کوئی پیپر چیک نہیں ہوا۔'
                          : 'No student sheets graded for this exam yet.'}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        {lang === 'ur'
                          ? 'اوپر موجود باکس سے بچوں کے پیپرز کی تصاویر اپلوڈ کریں۔'
                          : 'Upload one or multiple student MCQ bubble sheets above to populate this register.'}
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-3 px-4 w-16 whitespace-nowrap">{t.srNo}</th>
                            <th className="py-3 px-4 min-w-[170px] whitespace-nowrap">{t.studentName}</th>
                            <th className="py-3 px-4 min-w-[115px] whitespace-nowrap">{t.rollNo}</th>
                            <th className="py-3 px-4 text-right whitespace-nowrap">{t.totalMcqs}</th>
                            <th className="py-3 px-4 text-right whitespace-nowrap">{t.attempted}</th>
                            <th className="py-3 px-4 text-right whitespace-nowrap">{t.unattempted}</th>
                            <th className="py-3 px-4 text-right whitespace-nowrap">{t.obtainedMarks}</th>
                            <th className="py-3 px-4 text-right whitespace-nowrap">{t.correct}</th>
                            <th className="py-3 px-4 text-right whitespace-nowrap">{t.wrong}</th>
                            <th className="py-3 px-4 min-w-[140px] whitespace-nowrap">{t.remarks}</th>
                            <th className="no-print py-3 px-4 text-right whitespace-nowrap">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-sm">
                          {filteredResults.map((row) => {
                            const stats = getStudentAttemptStats(row);
                            return (
                            <tr key={row.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                                {row.serialNumber}
                              </td>
                              <td className="py-2 px-4">
                                <input
                                  type="text"
                                  value={row.studentName}
                                  placeholder=""
                                  aria-label={`Student name for row ${row.serialNumber}`}
                                  onChange={(e) =>
                                    updateResultCell(row.id, { studentName: e.target.value })
                                  }
                                  className="w-full px-2 py-1 text-sm text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-700 focus:bg-white rounded focus:outline-none"
                                />
                              </td>
                              <td className="py-2 px-4">
                                <input
                                  type="text"
                                  value={row.rollNumber}
                                  aria-label={`Roll number for row ${row.serialNumber}`}
                                  onChange={(e) =>
                                    updateResultCell(row.id, { rollNumber: e.target.value })
                                  }
                                  className="w-full px-2 py-1 font-mono text-xs font-semibold text-slate-900 tabular-nums bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-700 focus:bg-white rounded focus:outline-none"
                                />
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                                {row.totalQuestions}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-blue-700 tabular-nums">
                                {stats.attemptedCount}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-amber-700 tabular-nums">
                                {stats.unattemptedCount}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                                {row.obtainedMarks} / {row.totalQuestions}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                                <span className="inline-flex items-center gap-1 justify-end">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {row.correctCount}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-red-700 tabular-nums">
                                {stats.wrongCount}
                              </td>
                              <td className="py-2 px-4">
                                <input
                                  type="text"
                                  value={row.remarks}
                                  aria-label={`Remarks for row ${row.serialNumber}`}
                                  onChange={(e) =>
                                    updateResultCell(row.id, { remarks: e.target.value })
                                  }
                                  className="w-full px-2 py-1 text-xs font-medium text-slate-800 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-700 focus:bg-white rounded focus:outline-none"
                                />
                              </td>
                              <td className="no-print py-2 px-4 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setInspectedResult(row)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-white border border-slate-300 hover:bg-blue-50 rounded-md cursor-pointer whitespace-nowrap"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    {t.inspect}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteResultRow(row.id)}
                                    className="p-1.5 text-slate-400 hover:text-red-700 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                                    title="Delete row"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        )}
      </main>

      <SampleOmrModal
        open={sampleModalOpen}
        onClose={() => setSampleModalOpen(false)}
        assignedClass={assignedClass}
        assignedSubject={assignedSubject}
      />

      <SheetInspectorModal
        result={inspectedResult}
        onClose={() => setInspectedResult(null)}
        onRescan={handleRescanResult}
        onOverrideAnswer={handleOverrideAnswer}
      />
    </div>
  );
}
