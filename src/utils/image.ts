import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ExamRecord, StudentResultRecord } from '../types.ts';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export function isPdfFile(file: File): boolean {
  return (
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  );
}

export function isSupportedSheetFile(file: File): boolean {
  return file.type.startsWith('image/') || isPdfFile(file);
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 2000,
  quality = 0.90
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read file: ${file.name}`));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(`Invalid image file: ${file.name}`));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export async function pdfToDataUrls(
  file: File,
  maxWidth = 2000,
  quality = 0.90,
  maxPages = 60
): Promise<Array<{ label: string; dataUrl: string }>> {
  const buffer = await file.arrayBuffer();
  const pdf = await getDocument({ data: buffer }).promise;
  const pageCount = Math.min(pdf.numPages, maxPages);
  const pages: Array<{ label: string; dataUrl: string }> = [];

  for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(2.5, Math.max(1.4, maxWidth / Math.max(1, baseViewport.width)));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas context unavailable while rendering PDF.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    pages.push({
      label: pageCount > 1 ? `${file.name} (Page ${pageNum})` : file.name,
      dataUrl,
    });
  }

  return pages;
}

export async function fileToSheetImages(
  file: File,
  maxDimension = 2000,
  quality = 0.90
): Promise<Array<{ label: string; dataUrl: string }>> {
  if (isPdfFile(file)) {
    return pdfToDataUrls(file, maxDimension, quality);
  }
  const dataUrl = await compressImageToDataUrl(file, maxDimension, quality);
  return [{ label: file.name, dataUrl }];
}

export async function compressDataUrlForFirestore(
  dataUrl: string,
  maxChars = 420000
): Promise<string> {
  if (!dataUrl) return '';
  if (dataUrl.length <= maxChars) return dataUrl;

  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve('');
    img.onload = () => {
      const steps = [
        { maxDim: 1000, q: 0.68 },
        { maxDim: 820, q: 0.58 },
        { maxDim: 680, q: 0.48 },
        { maxDim: 520, q: 0.42 },
      ];

      for (const step of steps) {
        let { width, height } = img;
        if (width > step.maxDim || height > step.maxDim) {
          if (width >= height) {
            height = Math.round((height * step.maxDim) / width);
            width = step.maxDim;
          } else {
            width = Math.round((width * step.maxDim) / height);
            height = step.maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const out = canvas.toDataURL('image/jpeg', step.q);
        if (out.length <= maxChars) {
          resolve(out);
          return;
        }
      }
      resolve('');
    };
    img.src = dataUrl;
  });
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function getStudentAttemptStats(r: StudentResultRecord): {
  attemptedCount: number;
  unattemptedCount: number;
  wrongCount: number;
} {
  if (
    typeof r.attemptedCount === 'number' &&
    typeof r.unattemptedCount === 'number'
  ) {
    return {
      attemptedCount: r.attemptedCount,
      unattemptedCount: r.unattemptedCount,
      wrongCount: r.wrongCount,
    };
  }
  const answers = Array.isArray(r.answers) ? r.answers : [];
  const unattemptedCount = answers.filter((a) => a.studentOption === 'BLANK').length;
  const attemptedCount = Math.max(0, r.totalQuestions - unattemptedCount);
  const wrongCount =
    answers.length > 0
      ? answers.filter((a) => a.studentOption !== 'BLANK' && !a.isCorrect).length
      : r.wrongCount;
  return { attemptedCount, unattemptedCount, wrongCount };
}

export function exportResultsToCsv(exam: ExamRecord, results: StudentResultRecord[]): void {
  const headers = [
    'Sr. No',
    'Student Name',
    'Roll No',
    'Class',
    'Subject',
    'Total MCQs',
    'Solved',
    'Left',
    'Obtained Marks',
    'Correct',
    'Wrong',
    'Remarks',
  ];

  const rows = results.map((r) => {
    const stats = getStudentAttemptStats(r);
    return [
      r.serialNumber,
      r.studentName,
      r.rollNumber,
      r.assignedClass,
      r.assignedSubject,
      r.totalQuestions,
      stats.attemptedCount,
      stats.unattemptedCount,
      r.obtainedMarks,
      r.correctCount,
      stats.wrongCount,
      r.remarks,
    ];
  });

  const csvLines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  const csvContent = '\uFEFF' + csvLines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  const safeTitle = exam.title.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();
  link.href = url;
  link.download = `${exam.assignedClass}_${exam.assignedSubject}_${safeTitle}_results.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
