# MarkSheet OMR — Firebase + Node.js Hosting Guide

## Architecture
- **Database & Login**: Cloud Firestore + Firebase Google Authentication (permanent cloud storage)
- **AI OMR Scanner**: Express server (`server.ts`) calling Gemini Vision API securely on `/api/*`

## Important Hosting Rule
Because AI OMR scanning runs on `/api/*` (`server.ts`) to protect your `GEMINI_API_KEY`,
deploy this project on a Node.js host such as **Render.com** (Web Service), **Railway**, or a VPS.
Static-only hosts like Netlify Drop cannot execute `server.ts`.

## Deployment Steps
1. Upload extracted files to a GitHub repository.
2. Create a **Web Service** on Render.com (or Railway) pointing to that repository:
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Environment Variable:** `GEMINI_API_KEY=your_gemini_api_key`
3. In Firebase Console -> **Authentication -> Settings -> Authorized domains**,
   add your new live domain (e.g. `your-app.onrender.com`) so Google Sign-In works on it.