import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type {
  AcademicClass,
  AcademicSubject,
  AdminOverview,
  AnswerKeyEntry,
  ExamRecord,
  OptionLetter,
  QuestionComparison,
  StudentMarkOption,
  StudentResultRecord,
  TeacherRecord,
  TeacherStatus,
} from '../types.ts';

export const ADMIN_BOOTSTRAP_EMAIL = 'masimkhan750@gmail.com';

function timestampToIso(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) {
    try {
      return (value as Timestamp).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  if (typeof value === 'string' && value.length > 0) return value;
  return new Date().toISOString();
}

export function computeRemarks(obtained: number, total: number): string {
  if (total <= 0) return 'Pending';
  const pct = (obtained / total) * 100;
  if (pct >= 85) return 'Excellent';
  if (pct >= 70) return 'Very Good';
  if (pct >= 55) return 'Good';
  if (pct >= 40) return 'Pass';
  return 'Needs Improvement';
}

export function sanitizeAnswerKey(entries: AnswerKeyEntry[]): AnswerKeyEntry[] {
  const validOptions = new Set<OptionLetter>(['A', 'B', 'C', 'D']);
  return entries
    .filter(
      (item) =>
        Number.isInteger(item.questionNumber) &&
        item.questionNumber >= 1 &&
        item.questionNumber <= 200 &&
        validOptions.has(item.correctOption)
    )
    .map((item) => ({
      questionNumber: item.questionNumber,
      correctOption: item.correctOption,
      markType: item.markType ?? 'manual',
    }))
    .sort((a, b) => a.questionNumber - b.questionNumber);
}

function docToTeacher(id: string, data: Record<string, unknown>): TeacherRecord {
  return {
    id,
    name: String(data.name ?? ''),
    email: String(data.email ?? ''),
    assignedClass: data.assignedClass as AcademicClass,
    assignedSubject: data.assignedSubject as AcademicSubject,
    status: (data.status as TeacherStatus) ?? 'pending',
    createdAt: timestampToIso(data.createdAt),
    approvedAt: data.status === 'approved' ? timestampToIso(data.updatedAt) : undefined,
  };
}

function docToExam(id: string, data: Record<string, unknown>): ExamRecord {
  const rawKey = Array.isArray(data.answerKey) ? (data.answerKey as AnswerKeyEntry[]) : [];
  return {
    id,
    teacherId: String(data.teacherId ?? ''),
    teacherName: String(data.teacherName ?? ''),
    assignedClass: data.assignedClass as AcademicClass,
    assignedSubject: data.assignedSubject as AcademicSubject,
    title: String(data.title ?? ''),
    totalQuestions: Number(data.totalQuestions ?? rawKey.length),
    answerKeyImage: typeof data.answerKeyImage === 'string' && data.answerKeyImage ? data.answerKeyImage : undefined,
    answerKey: rawKey,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function docToResult(id: string, data: Record<string, unknown>): StudentResultRecord {
  const answers = Array.isArray(data.answers) ? (data.answers as QuestionComparison[]) : [];
  const totalQuestions = Number(data.totalQuestions ?? answers.length);
  const unattemptedCount =
    typeof data.unattemptedCount === 'number'
      ? data.unattemptedCount
      : answers.filter((a) => a.studentOption === 'BLANK').length;
  const attemptedCount =
    typeof data.attemptedCount === 'number'
      ? data.attemptedCount
      : Math.max(0, totalQuestions - unattemptedCount);

  return {
    id,
    examId: String(data.examId ?? ''),
    teacherId: String(data.teacherId ?? ''),
    assignedClass: data.assignedClass as AcademicClass,
    assignedSubject: data.assignedSubject as AcademicSubject,
    serialNumber: Number(data.serialNumber ?? 1),
    studentName: String(data.studentName ?? ''),
    rollNumber: String(data.rollNumber ?? '—'),
    totalQuestions,
    attemptedCount,
    unattemptedCount,
    obtainedMarks: Number(data.obtainedMarks ?? 0),
    correctCount: Number(data.correctCount ?? 0),
    wrongCount: Number(data.wrongCount ?? 0),
    remarks: String(data.remarks ?? ''),
    paperImage: typeof data.paperImage === 'string' && data.paperImage ? data.paperImage : undefined,
    detectedSubject:
      typeof data.detectedSubject === 'string' && data.detectedSubject ? data.detectedSubject : null,
    detectedClass:
      typeof data.detectedClass === 'string' && data.detectedClass ? data.detectedClass : null,
    answers,
    createdAt: timestampToIso(data.createdAt),
  };
}

// ================= AUTH & PROFILES =================
export async function checkIsAdmin(
  uid: string,
  email: string | null | undefined,
  emailVerified: boolean
): Promise<boolean> {
  if (!emailVerified) return false;
  if (email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()) {
    return true;
  }
  const path = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchTeacherProfile(uid: string): Promise<TeacherRecord | null> {
  const path = `teachers/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'teachers', uid));
    if (!snap.exists()) return null;
    return docToTeacher(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function registerTeacherProfile(params: {
  uid: string;
  email: string;
  name: string;
  assignedClass: AcademicClass;
  assignedSubject: AcademicSubject;
}): Promise<TeacherRecord> {
  const path = `teachers/${params.uid}`;
  const cleanName = params.name.trim().slice(0, 120) || 'Teacher';
  const cleanEmail = params.email.trim().slice(0, 160);
  try {
    await setDoc(doc(db, 'teachers', params.uid), {
      uid: params.uid,
      name: cleanName,
      email: cleanEmail,
      assignedClass: params.assignedClass,
      assignedSubject: params.assignedSubject,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const created = await fetchTeacherProfile(params.uid);
    if (!created) {
      throw new Error('Teacher profile creation failed.');
    }
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ================= ADMIN OPERATIONS =================
export function subscribeAllTeachers(
  onData: (teachers: TeacherRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'teachers';
  return onSnapshot(
    collection(db, path),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => docToTeacher(d.id, d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function updateTeacherRecord(
  teacherId: string,
  patch: Partial<{
    status: TeacherStatus;
    assignedClass: AcademicClass;
    assignedSubject: AcademicSubject;
    name: string;
  }>
): Promise<void> {
  const path = `teachers/${teacherId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.status) payload.status = patch.status;
  if (patch.assignedClass) payload.assignedClass = patch.assignedClass;
  if (patch.assignedSubject) payload.assignedSubject = patch.assignedSubject;
  if (typeof patch.name === 'string' && patch.name.trim()) {
    payload.name = patch.name.trim().slice(0, 120);
  }
  try {
    await updateDoc(doc(db, 'teachers', teacherId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeacherRecord(teacherId: string): Promise<void> {
  const path = `teachers/${teacherId}`;
  try {
    await deleteDoc(doc(db, 'teachers', teacherId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchAdminOverviewData(): Promise<AdminOverview> {
  try {
    const [teacherSnap, examSnap, resultSnap] = await Promise.all([
      getDocs(collection(db, 'teachers')),
      getDocs(collection(db, 'exams')),
      getDocs(collection(db, 'results')),
    ]);

    const teachers = teacherSnap.docs.map((d) => docToTeacher(d.id, d.data()));
    const exams = examSnap.docs.map((d) => docToExam(d.id, d.data()));
    const countsByExam = new Map<string, number>();
    for (const r of resultSnap.docs) {
      const exId = String(r.data().examId ?? '');
      countsByExam.set(exId, (countsByExam.get(exId) ?? 0) + 1);
    }

    return {
      totalTeachers: teachers.length,
      pendingTeachers: teachers.filter((t) => t.status === 'pending').length,
      approvedTeachers: teachers.filter((t) => t.status === 'approved').length,
      totalExams: exams.length,
      totalGradedSheets: resultSnap.size,
      exams: exams
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((e) => ({
          id: e.id,
          title: e.title,
          teacherName: e.teacherName,
          assignedClass: e.assignedClass,
          assignedSubject: e.assignedSubject,
          totalQuestions: e.totalQuestions,
          gradedCount: countsByExam.get(e.id) ?? 0,
          createdAt: e.createdAt,
        })),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin-overview');
  }
}

// ================= TEACHER EXAM & RESULT OPERATIONS =================
export function subscribeTeacherExams(
  teacherId: string,
  onData: (exams: Array<ExamRecord & { gradedCount?: number }>) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'exams';
  const q = query(collection(db, path), where('teacherId', '==', teacherId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => docToExam(d.id, d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeExamResults(
  examId: string,
  teacherId: string,
  onData: (results: StudentResultRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'results';
  const q = query(
    collection(db, path),
    where('examId', '==', examId),
    where('teacherId', '==', teacherId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => docToResult(d.id, d.data()))
        .sort((a, b) => a.serialNumber - b.serialNumber);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function createExamRecord(params: {
  teacherId: string;
  teacherName: string;
  assignedClass: AcademicClass;
  assignedSubject: AcademicSubject;
  title: string;
  answerKeyImage?: string;
  answerKey: AnswerKeyEntry[];
}): Promise<ExamRecord> {
  const cleanKey = sanitizeAnswerKey(params.answerKey);
  if (cleanKey.length === 0) {
    throw new Error('Answer key must contain at least one valid question.');
  }

  const examId = `exam-${crypto.randomUUID()}`;
  const path = `exams/${examId}`;
  const cleanTitle = params.title.trim().slice(0, 160) || `${params.assignedSubject} Exam`;
  const cleanTeacherName = params.teacherName.trim().slice(0, 120) || 'Teacher';
  const cleanImage = (params.answerKeyImage ?? '').slice(0, 450000);

  try {
    await setDoc(doc(db, 'exams', examId), {
      id: examId,
      teacherId: params.teacherId,
      teacherName: cleanTeacherName,
      assignedClass: params.assignedClass,
      assignedSubject: params.assignedSubject,
      title: cleanTitle,
      totalQuestions: cleanKey.length,
      answerKeyImage: cleanImage,
      answerKey: cleanKey,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(doc(db, 'exams', examId));
    return docToExam(examId, snap.data() ?? {});
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExamAnswerKeyAndRescore(
  exam: ExamRecord,
  rawAnswerKey: AnswerKeyEntry[]
): Promise<void> {
  const answerKey = sanitizeAnswerKey(rawAnswerKey);
  if (answerKey.length === 0) {
    throw new Error('Answer key cannot be empty.');
  }

  const examPath = `exams/${exam.id}`;
  try {
    const resultsSnap = await getDocs(
      query(
        collection(db, 'results'),
        where('examId', '==', exam.id),
        where('teacherId', '==', exam.teacherId)
      )
    );

    const batch = writeBatch(db);
    batch.update(doc(db, 'exams', exam.id), {
      answerKey,
      totalQuestions: answerKey.length,
      updatedAt: serverTimestamp(),
    });

    for (const rDoc of resultsSnap.docs) {
      const existing = docToResult(rDoc.id, rDoc.data());
      const ansMap = new Map(existing.answers.map((a) => [a.questionNumber, a]));
      let attempted = 0;
      let unattempted = 0;
      let correct = 0;
      let wrong = 0;

      const updatedAnswers: QuestionComparison[] = answerKey.map((k) => {
        const prev = ansMap.get(k.questionNumber);
        const studentOption: StudentMarkOption = prev?.studentOption ?? 'BLANK';
        const isCorrect = studentOption === k.correctOption;
        if (studentOption === 'BLANK') {
          unattempted += 1;
        } else {
          attempted += 1;
          if (isCorrect) correct += 1;
          else wrong += 1;
        }
        return {
          questionNumber: k.questionNumber,
          studentOption,
          correctOption: k.correctOption,
          isCorrect,
          markType: prev?.markType ?? 'blank',
        };
      });

      batch.update(doc(db, 'results', rDoc.id), {
        totalQuestions: answerKey.length,
        attemptedCount: attempted,
        unattemptedCount: unattempted,
        obtainedMarks: correct,
        correctCount: correct,
        wrongCount: wrong,
        remarks: computeRemarks(correct, answerKey.length).slice(0, 80),
        answers: updatedAnswers,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, examPath);
  }
}

export async function deleteExamWithResults(examId: string, teacherId: string): Promise<void> {
  const path = `exams/${examId}`;
  try {
    const resultsSnap = await getDocs(
      query(
        collection(db, 'results'),
        where('examId', '==', examId),
        where('teacherId', '==', teacherId)
      )
    );
    const batch = writeBatch(db);
    batch.delete(doc(db, 'exams', examId));
    for (const rDoc of resultsSnap.docs) {
      batch.delete(doc(db, 'results', rDoc.id));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createStudentResultRecord(params: {
  exam: ExamRecord;
  serialNumber: number;
  graded: {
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
  paperImage?: string;
}): Promise<StudentResultRecord> {
  const resultId = `res-${crypto.randomUUID()}`;
  const path = `results/${resultId}`;

  try {
    await setDoc(doc(db, 'results', resultId), {
      id: resultId,
      examId: params.exam.id,
      teacherId: params.exam.teacherId,
      assignedClass: params.exam.assignedClass,
      assignedSubject: params.exam.assignedSubject,
      serialNumber: Math.max(1, Math.floor(params.serialNumber)),
      studentName: params.graded.studentName.trim().slice(0, 120),
      rollNumber: (params.graded.rollNumber.trim() || '—').slice(0, 40),
      totalQuestions: params.graded.totalQuestions,
      attemptedCount: params.graded.attemptedCount,
      unattemptedCount: params.graded.unattemptedCount,
      obtainedMarks: params.graded.obtainedMarks,
      correctCount: params.graded.correctCount,
      wrongCount: params.graded.wrongCount,
      remarks: params.graded.remarks.slice(0, 80),
      paperImage: (params.paperImage ?? '').slice(0, 450000),
      detectedSubject: (params.graded.detectedSubject ?? '').slice(0, 80),
      detectedClass: (params.graded.detectedClass ?? '').slice(0, 80),
      answers: params.graded.answers,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(doc(db, 'results', resultId));
    return docToResult(resultId, snap.data() ?? {});
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudentResultMetadata(
  resultId: string,
  patch: { studentName?: string; rollNumber?: string; remarks?: string }
): Promise<void> {
  const path = `results/${resultId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.studentName === 'string') {
    payload.studentName = patch.studentName.trim().slice(0, 120);
  }
  if (typeof patch.rollNumber === 'string') {
    payload.rollNumber = (patch.rollNumber.trim() || '—').slice(0, 40);
  }
  if (typeof patch.remarks === 'string') {
    payload.remarks = patch.remarks.trim().slice(0, 80);
  }

  try {
    await updateDoc(doc(db, 'results', resultId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function overrideStudentAnswerInFirestore(
  result: StudentResultRecord,
  exam: ExamRecord,
  questionNumber: number,
  nextOption: StudentMarkOption
): Promise<StudentResultRecord> {
  const path = `results/${result.id}`;
  const keyMap = new Map(exam.answerKey.map((k) => [k.questionNumber, k.correctOption]));

  let attempted = 0;
  let unattempted = 0;
  let correct = 0;
  let wrong = 0;

  const updatedAnswers: QuestionComparison[] = result.answers.map((ans) => {
    const studentOption = ans.questionNumber === questionNumber ? nextOption : ans.studentOption;
    const correctOption = keyMap.get(ans.questionNumber) ?? ans.correctOption;
    const isCorrect = studentOption === correctOption;
    if (studentOption === 'BLANK') {
      unattempted += 1;
    } else {
      attempted += 1;
      if (isCorrect) correct += 1;
      else wrong += 1;
    }
    return {
      ...ans,
      studentOption,
      correctOption,
      isCorrect,
      markType:
        ans.questionNumber === questionNumber
          ? studentOption === 'BLANK'
            ? 'blank'
            : 'manual'
          : ans.markType,
    };
  });

  const remarks = computeRemarks(correct, updatedAnswers.length).slice(0, 80);

  try {
    await updateDoc(doc(db, 'results', result.id), {
      totalQuestions: updatedAnswers.length,
      attemptedCount: attempted,
      unattemptedCount: unattempted,
      obtainedMarks: correct,
      correctCount: correct,
      wrongCount: wrong,
      remarks,
      answers: updatedAnswers,
      updatedAt: serverTimestamp(),
    });
    return {
      ...result,
      totalQuestions: updatedAnswers.length,
      attemptedCount: attempted,
      unattemptedCount: unattempted,
      obtainedMarks: correct,
      correctCount: correct,
      wrongCount: wrong,
      remarks,
      answers: updatedAnswers,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function applyRescanToResultInFirestore(
  existing: StudentResultRecord,
  graded: {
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
  }
): Promise<StudentResultRecord> {
  const path = `results/${existing.id}`;
  const studentName = (existing.studentName || graded.studentName).trim().slice(0, 120);
  const rollNumber = (
    graded.rollNumber && graded.rollNumber !== '—' ? graded.rollNumber : existing.rollNumber
  )
    .trim()
    .slice(0, 40) || '—';

  try {
    await updateDoc(doc(db, 'results', existing.id), {
      studentName,
      rollNumber,
      totalQuestions: graded.totalQuestions,
      attemptedCount: graded.attemptedCount,
      unattemptedCount: graded.unattemptedCount,
      obtainedMarks: graded.obtainedMarks,
      correctCount: graded.correctCount,
      wrongCount: graded.wrongCount,
      remarks: graded.remarks.slice(0, 80),
      answers: graded.answers,
      detectedSubject: (graded.detectedSubject ?? '').slice(0, 80),
      detectedClass: (graded.detectedClass ?? '').slice(0, 80),
      updatedAt: serverTimestamp(),
    });
    return {
      ...existing,
      studentName,
      rollNumber,
      totalQuestions: graded.totalQuestions,
      attemptedCount: graded.attemptedCount,
      unattemptedCount: graded.unattemptedCount,
      obtainedMarks: graded.obtainedMarks,
      correctCount: graded.correctCount,
      wrongCount: graded.wrongCount,
      remarks: graded.remarks,
      answers: graded.answers,
      detectedSubject: graded.detectedSubject,
      detectedClass: graded.detectedClass,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudentResultAndRenumber(
  resultId: string,
  examId: string,
  teacherId: string
): Promise<void> {
  const path = `results/${resultId}`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'results'),
        where('examId', '==', examId),
        where('teacherId', '==', teacherId)
      )
    );
    const remaining = snap.docs
      .filter((d) => d.id !== resultId)
      .map((d) => ({ id: d.id, serialNumber: Number(d.data().serialNumber ?? 0) }))
      .sort((a, b) => a.serialNumber - b.serialNumber);

    const batch = writeBatch(db);
    batch.delete(doc(db, 'results', resultId));
    remaining.forEach((item, idx) => {
      const nextSerial = idx + 1;
      if (item.serialNumber !== nextSerial) {
        batch.update(doc(db, 'results', item.id), {
          serialNumber: nextSerial,
          updatedAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
