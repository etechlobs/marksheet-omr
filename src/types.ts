export const ACADEMIC_CLASSES = [
  '9th Class',
  '10th Class',
  '1st Year',
  '2nd Year',
] as const;

export type AcademicClass = (typeof ACADEMIC_CLASSES)[number];

export const ACADEMIC_SUBJECTS = [
  'Physics',
  'Chemistry',
  'Biology',
  'Mathematics',
  'Computer Science',
  'English',
  'Urdu',
  'Islamiat',
  'Pakistan Studies',
] as const;

export type AcademicSubject = (typeof ACADEMIC_SUBJECTS)[number];

export type OptionLetter = 'A' | 'B' | 'C' | 'D';
export type StudentMarkOption = OptionLetter | 'MULTIPLE' | 'BLANK';
export type TeacherStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type UserRole = 'admin' | 'teacher';

export interface AuthUser {
  id: string;
  role: UserRole;
  name: string;
  email: string;
  assignedClass?: AcademicClass;
  assignedSubject?: AcademicSubject;
  status?: TeacherStatus;
}

export interface TeacherRecord {
  id: string;
  name: string;
  email: string;
  assignedClass: AcademicClass;
  assignedSubject: AcademicSubject;
  status: TeacherStatus;
  createdAt: string;
  approvedAt?: string;
}

export interface AnswerKeyEntry {
  questionNumber: number;
  correctOption: OptionLetter;
  markType?: 'bubble' | 'tick' | 'manual' | 'ambiguous';
}

export interface ExamRecord {
  id: string;
  teacherId: string;
  teacherName: string;
  assignedClass: AcademicClass;
  assignedSubject: AcademicSubject;
  title: string;
  totalQuestions: number;
  answerKeyImage?: string;
  answerKey: AnswerKeyEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface QuestionComparison {
  questionNumber: number;
  studentOption: StudentMarkOption;
  correctOption: OptionLetter;
  isCorrect: boolean;
  markType: string;
}

export interface StudentResultRecord {
  id: string;
  examId: string;
  teacherId: string;
  assignedClass: AcademicClass;
  assignedSubject: AcademicSubject;
  serialNumber: number;
  studentName: string;
  rollNumber: string;
  totalQuestions: number;
  attemptedCount: number;
  unattemptedCount: number;
  obtainedMarks: number;
  correctCount: number;
  wrongCount: number;
  remarks: string;
  paperImage?: string;
  detectedSubject?: string | null;
  detectedClass?: string | null;
  answers: QuestionComparison[];
  createdAt: string;
}

export interface AdminOverview {
  totalTeachers: number;
  pendingTeachers: number;
  approvedTeachers: number;
  totalExams: number;
  totalGradedSheets: number;
  exams: Array<{
    id: string;
    title: string;
    teacherName: string;
    assignedClass: AcademicClass;
    assignedSubject: AcademicSubject;
    totalQuestions: number;
    gradedCount: number;
    createdAt: string;
  }>;
}
