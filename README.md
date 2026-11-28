# RideHisab

inDrive bike earnings calculator (PWA). Per-ride profit/loss, quick ride checker, daily history with month/search filters & CSV export, 7/14/30-day & monthly analysis, oil change tracker, expenses, and editable settings.

## Project Structure

```text
RideHisab/
├── frontend/          # React 19 + TypeScript + Vite + Tailwind CSS v4 + Recharts + PWA
├── backend/           # Node.js + Hono + Mongoose (MongoDB) + Zod
├── package.json       # Root workspace with single dev/build/typecheck commands
└── DATA-PLAN.md       # App domain & data behavior notes
```

## Setup & Run Locally

1. Install dependencies from the root folder:

```bash
npm install
```

2. Configure MongoDB (optional if MongoDB is running locally at `mongodb://127.0.0.1:27017/ridehisab`):

Copy `backend/.env.example` to `backend/.env` and set `MONGODB_URI` (local MongoDB or MongoDB Atlas URI).

3. Start both frontend (`http://localhost:5173`) and backend (`http://localhost:3001`) with a single command:

```bash
npm run dev
```

## Other Commands

```bash
npm run typecheck      # Type-check both frontend and backend
npm run build          # Build backend (dist/) and frontend (dist/)
npm start              # Run production server (serves API + built frontend on port 3001)
```
