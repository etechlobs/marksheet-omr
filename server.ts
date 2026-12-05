import 'dotenv/config';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import express, { type NextFunction, type Request, type Response } from 'express';
import JSZip from 'jszip';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';

import {
  ACADEMIC_CLASSES,
  ACADEMIC_SUBJECTS,
  type AcademicClass,
  type AcademicSubject,
  type AnswerKeyEntry,
} from './src/types.ts';
import {
  analyzeAnswerKeyImage,
  gradeStudentSheetImage,
} from './server/omr.ts';

const firebaseConfig = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf-8')
) as { projectId: string };

interface FirebaseAuthenticatedRequest extends Request {
  firebaseUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    name: string;
  };
}

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_BOOTSTRAP_EMAIL = 'masimkhan750@gmail.com';

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAdminAuth(adminApp);

function sanitizeAnswerKey(entries: AnswerKeyEntry[]): AnswerKeyEntry[] {
  const validOptions = new Set(['A', 'B', 'C', 'D']);
  return entries
    .filter(
      (item) =>
        Number.isInteger(item.questionNumber) &&
        item.questionNumber >= 1 &&
        item.questionNumber <= 200 &&
        validOptions.has(item.correctOption)
    )
    .sort((a, b) => a.questionNumber - b.questionNumber);
}

async function requireFirebaseAuth(
  req: FirebaseAuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
    return;
  }
  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Missing Firebase authentication token.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email || decoded.email_verified !== true) {
      res.status(403).json({ error: 'Verified Google email is required.' });
      return;
    }
    req.firebaseUser = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: Boolean(decoded.email_verified),
      name: typeof decoded.name === 'string' ? decoded.name : decoded.email,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, database: 'firestore' });
  });

  // Admin-only clean project ZIP download for external Node.js domain hosting
  app.get(
    '/api/admin/export-source-zip',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const userEmail = req.firebaseUser?.email.toLowerCase() ?? '';
        if (userEmail !== ADMIN_BOOTSTRAP_EMAIL.toLowerCase()) {
          res.status(403).json({ error: 'Only the primary Admin can export the source archive.' });
          return;
        }

        const rootDir = path.resolve(process.cwd());
        const zip = new JSZip();

        const rootFiles = [
          'package.json',
          'tsconfig.json',
          'vite.config.ts',
          'index.html',
          'metadata.json',
          '.env.example',
          '.gitignore',
          'server.ts',
          'firebase-applet-config.json',
          'firebase-blueprint.json',
          'firestore.rules',
          'eslint.config.js',
        ];

        for (const relPath of rootFiles) {
          const absPath = path.resolve(rootDir, relPath);
          if (!absPath.startsWith(rootDir + path.sep)) continue;
          try {
            const content = await fs.readFile(absPath);
            zip.file(relPath, content);
          } catch {
            // Skip optional missing files
          }
        }

        const addDirectoryToZip = async (dirRel: string) => {
          const dirAbs = path.resolve(rootDir, dirRel);
          if (!dirAbs.startsWith(rootDir + path.sep)) return;
          let entries;
          try {
            entries = await fs.readdir(dirAbs, { withFileTypes: true });
          } catch {
            return;
          }
          for (const entry of entries) {
            if (
              entry.name.startsWith('.') ||
              entry.name === 'node_modules' ||
              entry.name === 'dist'
            ) {
              continue;
            }
            const childRel = path.posix.join(dirRel.replace(/\\/g, '/'), entry.name);
            const childAbs = path.resolve(rootDir, childRel);
            if (!childAbs.startsWith(rootDir + path.sep)) continue;
            if (entry.isDirectory()) {
              await addDirectoryToZip(childRel);
            } else if (entry.isFile()) {
              const data = await fs.readFile(childAbs);
              zip.file(childRel, data);
            }
          }
        };

        await addDirectoryToZip('server');
        await addDirectoryToZip('src');

        const deployGuide = [
          '# MarkSheet OMR — Firebase + Node.js Hosting Guide',
          '',
          '## Architecture',
          '- **Database & Login**: Cloud Firestore + Firebase Google Authentication (permanent cloud storage)',
          '- **AI OMR Scanner**: Express server (`server.ts`) calling Gemini Vision API securely on `/api/*`',
          '',
          '## Important Hosting Rule',
          'Because AI OMR scanning runs on `/api/*` (`server.ts`) to protect your `GEMINI_API_KEY`,',
          'deploy this project on a Node.js host such as **Render.com** (Web Service), **Railway**, or a VPS.',
          'Static-only hosts like Netlify Drop cannot execute `server.ts`.',
          '',
          '## Deployment Steps',
          '1. Upload extracted files to a GitHub repository.',
          '2. Create a **Web Service** on Render.com (or Railway) pointing to that repository:',
          '   - **Build Command:** `npm install && npm run build`',
          '   - **Start Command:** `npm start`',
          '   - **Environment Variable:** `GEMINI_API_KEY=your_gemini_api_key`',
          '3. In Firebase Console -> **Authentication -> Settings -> Authorized domains**,',
          '   add your new live domain (e.g. `your-app.onrender.com`) so Google Sign-In works on it.',
        ].join('\n');
        zip.file('DEPLOY.md', deployGuide);

        const buffer = await zip.generateAsync({
          type: 'nodebuffer',
          compression: 'DEFLATE',
          compressionOptions: { level: 6 },
        });

        res.setHeader('Content-Type', 'application/zip');
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="marksheet-omr-firebase-project.zip"'
        );
        res.send(buffer);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to build project archive.',
        });
      }
    }
  );

  // Analyze Answer Key Photo via Gemini Vision + Strict Subject/Class Lock
  app.post(
    '/api/teacher/analyze-answer-key',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const imageDataUrl = typeof req.body?.image === 'string' ? req.body.image : '';
        const assignedClass = req.body?.assignedClass as AcademicClass;
        const assignedSubject = req.body?.assignedSubject as AcademicSubject;

        if (!imageDataUrl) {
          res.status(400).json({ error: 'Answer Key image is required.' });
          return;
        }
        if (
          !ACADEMIC_CLASSES.includes(assignedClass) ||
          !ACADEMIC_SUBJECTS.includes(assignedSubject)
        ) {
          res.status(400).json({ error: 'Valid assignedClass and assignedSubject are required.' });
          return;
        }

        const analysis = await analyzeAnswerKeyImage(
          imageDataUrl,
          assignedClass,
          assignedSubject
        );
        res.json({ analysis });
      } catch (err: unknown) {
        const e = err as Error & { statusCode?: number; code?: string };
        res.status(e.statusCode ?? 500).json({
          code: e.code,
          error: e.message || 'Failed to analyze Answer Key image.',
        });
      }
    }
  );

  // Grade a Student MCQ Bubble Sheet photo via Gemini Vision + Strict Subject/Class Lock
  app.post(
    '/api/teacher/grade-sheet',
    requireFirebaseAuth,
    async (req: FirebaseAuthenticatedRequest, res) => {
      try {
        const imageDataUrl = typeof req.body?.image === 'string' ? req.body.image : '';
        const assignedClass = req.body?.assignedClass as AcademicClass;
        const assignedSubject = req.body?.assignedSubject as AcademicSubject;
        const rawKey = Array.isArray(req.body?.answerKey)
          ? (req.body.answerKey as AnswerKeyEntry[])
          : [];
        const answerKey = sanitizeAnswerKey(rawKey);

        if (!imageDataUrl) {
          res.status(400).json({ error: 'Student sheet image is required.' });
          return;
        }
        if (
          !ACADEMIC_CLASSES.includes(assignedClass) ||
          !ACADEMIC_SUBJECTS.includes(assignedSubject)
        ) {
          res.status(400).json({ error: 'Valid assignedClass and assignedSubject are required.' });
          return;
        }
        if (answerKey.length === 0) {
          res.status(400).json({ error: 'A valid Answer Key is required before grading.' });
          return;
        }

        const graded = await gradeStudentSheetImage(
          imageDataUrl,
          assignedClass,
          assignedSubject,
          answerKey
        );

        res.json({ graded });
      } catch (err: unknown) {
        const e = err as Error & { statusCode?: number; code?: string };
        res.status(e.statusCode ?? 500).json({
          code: e.code,
          error: e.message || 'Failed to grade student sheet.',
        });
      }
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MarkSheet OMR server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
