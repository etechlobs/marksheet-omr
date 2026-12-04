import { GoogleGenAI, Type, ThinkingLevel, GenerateContentResponse } from '@google/genai';
import type {
  AcademicClass,
  AcademicSubject,
  AnswerKeyEntry,
  OptionLetter,
  QuestionComparison,
  StudentMarkOption,
} from '../src/types.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const SUBJECT_ALIASES: Record<string, AcademicSubject> = {
  physics: 'Physics',
  phy: 'Physics',
  chemistry: 'Chemistry',
  chem: 'Chemistry',
  biology: 'Biology',
  bio: 'Biology',
  mathematics: 'Mathematics',
  math: 'Mathematics',
  maths: 'Mathematics',
  'computer science': 'Computer Science',
  computer: 'Computer Science',
  cs: 'Computer Science',
  english: 'English',
  eng: 'English',
  urdu: 'Urdu',
  islamiat: 'Islamiat',
  islamiyat: 'Islamiat',
  'pakistan studies': 'Pakistan Studies',
  'pak studies': 'Pakistan Studies',
  pst: 'Pakistan Studies',
};

const CLASS_ALIASES: Record<string, AcademicClass> = {
  '9th': '9th Class',
  '9th class': '9th Class',
  'class 9': '9th Class',
  'class 9th': '9th Class',
  '9': '9th Class',
  ix: '9th Class',
  matric1: '9th Class',
  'ssc i': '9th Class',
  'ssc 1': '9th Class',
  'ssc part 1': '9th Class',
  '10th': '10th Class',
  '10th class': '10th Class',
  'class 10': '10th Class',
  'class 10th': '10th Class',
  '10': '10th Class',
  x: '10th Class',
  'ssc ii': '10th Class',
  'ssc 2': '10th Class',
  'ssc part 2': '10th Class',
  '1st year': '1st Year',
  'first year': '1st Year',
  '11th': '1st Year',
  '11th class': '1st Year',
  'class 11': '1st Year',
  xi: '1st Year',
  'fsc part 1': '1st Year',
  'part 1': '1st Year',
  'hssc i': '1st Year',
  'hssc 1': '1st Year',
  'hssc part 1': '1st Year',
  '2nd year': '2nd Year',
  'second year': '2nd Year',
  '12th': '2nd Year',
  '12th class': '2nd Year',
  'class 12': '2nd Year',
  xii: '2nd Year',
  'fsc part 2': '2nd Year',
  'part 2': '2nd Year',
  'hssc ii': '2nd Year',
  'hssc 2': '2nd Year',
  'hssc part 2': '2nd Year',
};

export function normalizeDetectedSubject(raw: string | null | undefined): AcademicSubject | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');
  if (!cleaned) return null;
  if (SUBJECT_ALIASES[cleaned]) return SUBJECT_ALIASES[cleaned];
  for (const [alias, canonical] of Object.entries(SUBJECT_ALIASES)) {
    if (cleaned.includes(alias)) return canonical;
  }
  return null;
}

export function normalizeDetectedClass(raw: string | null | undefined): AcademicClass | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');
  if (!cleaned) return null;
  if (CLASS_ALIASES[cleaned]) return CLASS_ALIASES[cleaned];
  for (const [alias, canonical] of Object.entries(CLASS_ALIASES)) {
    const regex = new RegExp(`\\b${alias.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (regex.test(cleaned)) return canonical;
  }
  return null;
}

export function validateSubjectAndClassLock(
  detectedSubjectRaw: string | null | undefined,
  detectedClassRaw: string | null | undefined,
  expectedClass: AcademicClass,
  expectedSubject: AcademicSubject
): { ok: true } | { ok: false; code: string; message: string } {
  const detectedSubject = normalizeDetectedSubject(detectedSubjectRaw);
  const detectedClass = normalizeDetectedClass(detectedClassRaw);

  if (detectedSubject && detectedSubject !== expectedSubject) {
    return {
      ok: false,
      code: 'SUBJECT_MISMATCH',
      message: `Subject lock violation: This paper shows "${detectedSubjectRaw?.trim() || detectedSubject}", which cannot be uploaded or graded by a ${expectedSubject} teacher.`,
    };
  }

  if (detectedClass && detectedClass !== expectedClass) {
    return {
      ok: false,
      code: 'CLASS_MISMATCH',
      message: `Class lock violation: This paper shows "${detectedClassRaw?.trim() || detectedClass}", which cannot be uploaded or graded by a ${expectedClass} teacher.`,
    };
  }

  return { ok: true };
}

export function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw new Error('Invalid image format. Please upload a JPEG, PNG, or WebP image.');
  }
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  return { mimeType, base64: match[2] };
}

export interface AnalyzedAnswerKeyResult {
  detectedSubject: string | null;
  detectedClass: string | null;
  totalQuestions: number;
  answers: AnswerKeyEntry[];
}

function isTransientOverloadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED')
  );
}

function toFriendlyAiError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand')) {
    const friendly = new Error(
      'The scanning server is temporarily busy due to high demand. Please click Retry Scan or try again in a few seconds.'
    ) as Error & { statusCode?: number };
    friendly.statusCode = 503;
    return friendly;
  }
  return err instanceof Error ? err : new Error(msg || 'AI scanning failed.');
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
): Promise<GenerateContentResponse> {
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', delayMs: 0 },
    { model: 'gemini-4-hydrogen', delayMs: 1200 },
    { model: 'gemini-3.1-flash-lite', delayMs: 800 },
    { model: 'gemini-3.1-flash-lite', delayMs: 1800 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, attempt.delayMs));
    }
    try {
      const mergedConfig =
        attempt.model === 'gemini-4-hydrogen'
          ? {
              ...params.config,
              seed: 42,
              thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
            }
          : {
              ...params.config,
              seed: 42,
            };

      return await ai.models.generateContent({
        model: attempt.model,
        ...params,
        config: mergedConfig,
      });
    } catch (err) {
      lastError = err;
      if (!isTransientOverloadError(err)) {
        throw err;
      }
    }
  }
  throw toFriendlyAiError(lastError);
}

export async function analyzeAnswerKeyImage(
  imageDataUrl: string,
  expectedClass: AcademicClass,
  expectedSubject: AcademicSubject
): Promise<AnalyzedAnswerKeyResult> {
  const { mimeType, base64 } = parseDataUrl(imageDataUrl);
  const ai = getGeminiClient();

  const prompt = [
    'You are an ultra-precise OMR (Optical Mark Recognition) and MCQ Answer Key scanner.',
    'Analyze this single-page MCQ Answer Key image/PDF page carefully.',
    'It may be EITHER:',
    '  (A) A bubble/OMR sheet where each question has 4 options (A, B, C, D) with a pen-filled bubble, tick mark (✓), or circled letter, OR',
    '  (B) A printed Answer Key table/list showing question numbers and their correct option letters (e.g., "1: A", "2: B", "3: C", "1. D", "Q1 = B").',
    'Rules:',
    '1. If a Subject name (e.g., Physics, Chemistry, Biology, Mathematics) is printed or written on the sheet, extract it into detectedSubject; otherwise return null.',
    '2. If a Class/Grade (e.g., 9th, 10th, 1st Year, 2nd Year, HSSC-I, HSSC-II, SSC-I, SSC-II) is printed or written on the sheet, extract it into detectedClass; otherwise return null.',
    '3. Extract every MCQ numbered question in order (1, 2, 3...) along with its correctOption ("A", "B", "C", or "D") and markType ("bubble", "tick", or "ambiguous").',
    '4. Ignore non-MCQ descriptive/short-question rubrics if an MCQ Answer Key section is present; extract the MCQ Answer Key items cleanly.',
    `Context: The teacher uploading this key is assigned to ${expectedClass} - ${expectedSubject}. Still report the exact subject/class printed on the sheet honestly if visible.`,
  ].join('\n');

  const response: GenerateContentResponse = await generateContentWithRetry(ai, {
    contents: {
      parts: [
        { inlineData: { mimeType, data: base64 } },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedSubject: { type: Type.STRING, nullable: true },
          detectedClass: { type: Type.STRING, nullable: true },
          answers: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                questionNumber: { type: Type.INTEGER },
                correctOption: { type: Type.STRING, nullable: true },
                markType: { type: Type.STRING },
              },
              required: ['questionNumber', 'correctOption', 'markType'],
            },
          },
        },
        required: ['answers'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as {
    detectedSubject?: string | null;
    detectedClass?: string | null;
    answers?: Array<{
      questionNumber: number;
      correctOption?: string | null;
      markType?: string;
    }>;
  };

  const lockCheck = validateSubjectAndClassLock(
    parsed.detectedSubject,
    parsed.detectedClass,
    expectedClass,
    expectedSubject
  );
  if (!lockCheck.ok) {
    const err = new Error(lockCheck.message) as Error & { code?: string; statusCode?: number };
    err.code = lockCheck.code;
    err.statusCode = 403;
    throw err;
  }

  const validOptions = new Set<OptionLetter>(['A', 'B', 'C', 'D']);
  const normalizedAnswers: AnswerKeyEntry[] = (parsed.answers ?? [])
    .filter((a) => Number.isInteger(a.questionNumber) && a.questionNumber >= 1)
    .map((a): AnswerKeyEntry => {
      const opt = (a.correctOption ?? '').trim().toUpperCase() as OptionLetter;
      const markType: AnswerKeyEntry['markType'] =
        a.markType === 'bubble' || a.markType === 'tick' ? a.markType : 'ambiguous';
      return {
        questionNumber: a.questionNumber,
        correctOption: validOptions.has(opt) ? opt : 'A',
        markType,
      };
    })
    .sort((a, b) => a.questionNumber - b.questionNumber);

  if (normalizedAnswers.length === 0) {
    throw new Error(
      'Could not detect any marked MCQ answers on this Answer Key image. Please upload a clearer photo.'
    );
  }

  return {
    detectedSubject: parsed.detectedSubject ?? null,
    detectedClass: parsed.detectedClass ?? null,
    totalQuestions: normalizedAnswers.length,
    answers: normalizedAnswers,
  };
}

export interface GradedStudentSheet {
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

export function computeRemarks(obtained: number, total: number): string {
  if (total <= 0) return 'Pending';
  const pct = (obtained / total) * 100;
  if (pct >= 85) return 'Excellent';
  if (pct >= 70) return 'Very Good';
  if (pct >= 55) return 'Good';
  if (pct >= 40) return 'Pass';
  return 'Needs Improvement';
}

export async function gradeStudentSheetImage(
  imageDataUrl: string,
  expectedClass: AcademicClass,
  expectedSubject: AcademicSubject,
  answerKey: AnswerKeyEntry[]
): Promise<GradedStudentSheet> {
  const { mimeType, base64 } = parseDataUrl(imageDataUrl);
  const ai = getGeminiClient();

  const totalQuestions = answerKey.length;
  const prompt = [
    'You are an ultra-precise optical OMR (Optical Mark Recognition) student MCQ bubble sheet scanner.',
    `This single-page MCQ sheet contains questions 1 to ${totalQuestions}, each with 4 options (A, B, C, D).`,
    'CRITICAL SCANNING PROCEDURE — follow every step carefully:',
    '1. Header extraction:',
    '   - If a Subject name (e.g. Physics, Chemistry, Biology, Mathematics) is printed/written at the top, extract it into detectedSubject; otherwise null.',
    '   - If a Class/Grade (e.g. 9th, 10th, 1st Year, 2nd Year, HSSC-I, HSSC-II, SSC-I, SSC-II) is printed/written at the top, extract it into detectedClass; otherwise null.',
    '   - Extract studentName ONLY if visibly written/printed in the Name field. If blank/missing, return "" — NEVER invent a name.',
    '   - Extract rollNumber digits from the Roll No box/line accurately (e.g. "7654321"). If unreadable, return "Unreadable".',
    '2. Layout & Dominant Marking Style:',
    '   - First map the exact multi-column or multi-block layout of the sheet (for example: Q1-Q10 in column 1, Q11-Q20 in column 2, Q21-Q30 in column 3, Q31-Q40 in column 4, and smaller blocks like Q41-Q44, Q45-Q48 below). Keep question numbers strictly aligned to their printed row numbers.',
    '   - Determine dominantMarkStyle ("bubble" if answered items are solidly shaded/darkened circles, or "tick" if the student answered the whole sheet with checkmarks/ticks).',
    '3. Independent Row-by-Row Visual Check (1 to ' + totalQuestions + '):',
    '   - Inspect EACH question row independently by looking directly at its 4 circles (A), (B), (C), (D) on THAT exact row.',
    '   - ANTI-PATTERN RULE: NEVER guess or copy an answer from neighboring rows just because rows above or below form a vertical streak in the same column. For example, if Q2 has C filled and Q4-Q10 have C filled, still inspect Q1 and Q3 directly: if Q1 has B filled report B; if all 4 circles on Q3 are empty/hollow, report "BLANK"!',
    '   - ANTI-SMUDGE / BLANK RULE: On bubble-filled sheets (dominantMarkStyle = "bubble"), a circle ONLY counts as selected if its interior is substantially darkened/shaded with ink (roughly >50% filled). If a circle is mostly white/hollow and only contains a tiny stray dot, light pencil/pen smudge, erased residue, or tiny faint scratch, you MUST return "BLANK" (markType "blank") — do NOT treat stray smudges or tiny specks inside hollow circles as "tick"!',
    '   - Only return markType "tick" when there is a clear, deliberate, unmistakable checkmark (✓) rather than a stray dot or smudge.',
    '   - Return "A", "B", "C", or "D" when exactly one option on that row is genuinely marked.',
    '   - Return "MULTIPLE" only if two or more options on that same row are clearly darkened/marked.',
    '   - Return "BLANK" when no option on that row is genuinely marked.',
  ].join('\n');

  const response: GenerateContentResponse = await generateContentWithRetry(ai, {
    contents: {
      parts: [
        { inlineData: { mimeType, data: base64 } },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedSubject: { type: Type.STRING, nullable: true },
          detectedClass: { type: Type.STRING, nullable: true },
          studentName: { type: Type.STRING },
          rollNumber: { type: Type.STRING },
          dominantMarkStyle: { type: Type.STRING },
          answers: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                questionNumber: { type: Type.INTEGER },
                studentOption: { type: Type.STRING },
                markType: { type: Type.STRING },
              },
              required: ['questionNumber', 'studentOption', 'markType'],
            },
          },
        },
        required: ['studentName', 'rollNumber', 'dominantMarkStyle', 'answers'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as {
    detectedSubject?: string | null;
    detectedClass?: string | null;
    studentName?: string;
    rollNumber?: string;
    dominantMarkStyle?: string;
    answers?: Array<{
      questionNumber: number;
      studentOption?: string;
      markType?: string;
    }>;
  };

  const lockCheck = validateSubjectAndClassLock(
    parsed.detectedSubject,
    parsed.detectedClass,
    expectedClass,
    expectedSubject
  );
  if (!lockCheck.ok) {
    const err = new Error(lockCheck.message) as Error & { code?: string; statusCode?: number };
    err.code = lockCheck.code;
    err.statusCode = 403;
    throw err;
  }

  const answerMap = new Map<number, { option: StudentMarkOption; markType: string }>();
  const validStudentOpts = new Set<StudentMarkOption>(['A', 'B', 'C', 'D', 'MULTIPLE', 'BLANK']);

  for (const ans of parsed.answers ?? []) {
    const normalized = (ans.studentOption ?? 'BLANK').trim().toUpperCase() as StudentMarkOption;
    answerMap.set(ans.questionNumber, {
      option: validStudentOpts.has(normalized) ? normalized : 'BLANK',
      markType: ans.markType ?? 'blank',
    });
  }

  let attemptedCount = 0;
  let unattemptedCount = 0;
  let correctCount = 0;
  let wrongCount = 0;
  const comparisons: QuestionComparison[] = answerKey.map((keyItem) => {
    const found = answerMap.get(keyItem.questionNumber);
    const studentOption: StudentMarkOption = found?.option ?? 'BLANK';
    const isCorrect = studentOption === keyItem.correctOption;
    if (studentOption === 'BLANK') {
      unattemptedCount += 1;
    } else {
      attemptedCount += 1;
      if (isCorrect) {
        correctCount += 1;
      } else {
        wrongCount += 1;
      }
    }
    return {
      questionNumber: keyItem.questionNumber,
      studentOption,
      correctOption: keyItem.correctOption,
      isCorrect,
      markType: found?.markType ?? 'blank',
    };
  });

  const obtainedMarks = correctCount;
  const studentName = (parsed.studentName ?? '').trim();
  const rollNumber = (parsed.rollNumber ?? '').trim() || '—';

  return {
    studentName,
    rollNumber,
    detectedSubject: parsed.detectedSubject ?? null,
    detectedClass: parsed.detectedClass ?? null,
    totalQuestions,
    attemptedCount,
    unattemptedCount,
    obtainedMarks,
    correctCount,
    wrongCount,
    remarks: computeRemarks(obtainedMarks, totalQuestions),
    answers: comparisons,
  };
}
