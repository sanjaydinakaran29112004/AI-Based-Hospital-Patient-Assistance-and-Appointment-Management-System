# AI-Based Hospital Patient Assistance and Appointment Management System

An enterprise-level, beginner-friendly **MERN (TypeScript) + Python AI/ML** healthcare platform for **MedCare General Hospital**. Approximately **75%** of the core system is implemented and runnable; the remaining **25%** is reserved for supervised intern verification, debugging, and feature completion.

---

## 1. Project Overview

- **Project Title:** AI-Based Hospital Patient Assistance and Appointment Management System
- **Technology Stack:**
  - **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS v4, Redux Toolkit, TanStack Query, React Hook Form, Zod, React Router DOM, Axios, Recharts, Lucide React, Socket.IO Client
  - **Backend:** Node.js, TypeScript, Express.js (Modular Monolith), Mongoose, JWT (Access + Refresh Token Rotation), `bcryptjs`, Zod, Helmet, Rate Limiting, Winston, Socket.IO, Nodemailer, Swagger OpenAPI
  - **Database:** MongoDB (`hospital_management`)
  - **AI/ML Service:** Python, FastAPI, Uvicorn, Scikit-learn (TF-IDF + Logistic Regression, Gradient Boosting, Random Forest), Pandas, NumPy, Joblib, Pytest
- **Architecture:**
  - React Frontend (`http://localhost:5173`) → Node.js Express Backend (`http://localhost:5000/api/v1`) → MongoDB (`127.0.0.1:27017`)
  - Node.js Backend → Python FastAPI AI Service (`http://127.0.0.1:8000`) → Intent/Ranking/Forecast Prediction → Node.js MongoDB Enrichment → React Frontend
  - Node.js Backend → Socket.IO → Real-Time Queue & Notification Updates in React
- **5 User Roles:** `super_admin`, `hospital_admin`, `doctor`, `receptionist`, `patient`

---

## 2. Where the Dataset is Present & How It Is Used

There are **three** data sources in this project:

### A. NLP Chatbot Intent Dataset (Primary ML Dataset)
- **Location:** `ai-service/dataset/intents.json`
- **What is inside:** 19 hospital administrative intents (`greeting`, `hospital_location`, `hospital_working_hours`, `hospital_branches`, `department_information`, `doctor_search`, `doctor_specialization`, `doctor_availability`, `appointment_booking`, `appointment_status`, `appointment_cancellation_guidance`, `consultation_fees`, `queue_status`, `billing_information`, `hospital_facilities`, `contact_information`, `support_request`, `general_faqs`, `unknown_query`), each containing example user `patterns` and base `responses`.
- **How it is used:**
  1. **Training (`ai-service/train_model.py`):** Loads `dataset/intents.json`, normalizes text via `preprocessing.py`, splits into 75% training / 25% test sets, builds a **TF-IDF Vectorizer**, and trains a **Logistic Regression** classifier. It saves `models/intent_model.joblib`, `models/vectorizer.joblib`, and real evaluation metrics in `models/metrics.json`.
  2. **Runtime Prediction (`ai-service/predict.py` & `main.py`):** When a user asks a question in the React `ChatWidget`, React sends it to Node.js (`POST /api/v1/ai/chat`), Node.js calls Python (`POST http://127.0.0.1:8000/predict`), and Python returns the predicted `intent` and `confidence`.
  3. **Live MongoDB Enrichment (`backend/src/modules/ai/ai.routes.ts`):** For dynamic queries (such as `department_information`, `hospital_branches`, `doctor_search`, `doctor_availability`, `consultation_fees`, and `appointment_status`), Node.js queries live MongoDB collections so the chatbot never relies on stale hardcoded data.

### B. Synthetic Operational Datasets (Demand Forecasting & No-Show Analytics)
- **Location:** Generated programmatically inside `ai-service/train_model.py` (`train_demand_forecasting_baseline` and `train_noshow_experimental_model`).
- **How it is used:**
  - Trains `models/demand_model.joblib` (`GradientBoostingRegressor`) to predict daily appointment volume by weekday, department, and branch.
  - Trains `models/noshow_model.joblib` (`RandomForestClassifier`) in experimental shadow mode only (never used to deny or penalize care).

### C. Hospital Database Seed Dataset (MongoDB Development Data)
- **Location:** `backend/src/seeders/seed.ts`
- **What is inside (Fictional Data Only):** 1 Super Admin, 3 Branch Admins, 3 Hospital Branches, 10 Departments, 30 Doctors + weekly schedules, 6 Receptionists, 100 Patients, 300 Appointments, Queue Tokens, Invoices, FAQs, KnowledgeBase entries, Notifications, Feedback, and Support Tickets.
- **How it is used:** Run `npm run seed` in `backend/` once to populate MongoDB (`hospital_management`) for local development and testing.

---

## 3. Prerequisites (Windows)

1. **Node.js (v20+ or v22 LTS) & npm**
2. **Python (3.11 – 3.13) & pip**
3. **MongoDB Community Server (7.0+ / 8.0+)** + **MongoDB Compass**
4. **Git**, **Visual Studio Code**, **Postman**

Verify in PowerShell:

```powershell
node -v
npm -v
python --version
pip --version
git --version
mongod --version
```

---

## 4. Project Folder Structure

```text
AI-Based-Hospital-Patient-Assistance-and-Appointment-Management-System/
├── frontend/                     # React + TypeScript + Vite + Tailwind + Redux (Port 5173)
│   ├── src/
│   │   ├── components/           # Shared UI (UI.tsx, ChatWidget.tsx)
│   │   ├── layouts/              # PublicLayout.tsx, DashboardLayout.tsx
│   │   ├── pages/                # public/, patient/, doctor/, reception/, admin/, shared/
│   │   ├── routes/               # ProtectedRoute.tsx
│   │   ├── services/             # api.ts, socket.ts
│   │   ├── store/                # Redux Toolkit store.ts
│   │   └── types/                # TypeScript interfaces
│   ├── .env.example
│   └── package.json
├── backend/                      # Node.js + TypeScript + Express Modular Monolith (Port 5000)
│   ├── src/
│   │   ├── config/               # env.ts, db.ts, logger.ts, swagger.ts
│   │   ├── common/               # AppError.ts, asyncHandler.ts, permissions.ts, slotGenerator.ts
│   │   ├── database/models/      # auth, org, clinical, billing, support Mongoose schemas
│   │   ├── middleware/           # auth, error, validate (Zod)
│   │   ├── modules/              # auth, branches, departments, doctors, patients, schedules, appointments, queue, billing, ai, crm
│   │   ├── seeders/seed.ts       # Enterprise fictional data seeder
│   │   ├── services/             # email.service.ts, notification.service.ts
│   │   ├── sockets/              # socketServer.ts (Socket.IO)
│   │   ├── app.ts
│   │   └── server.ts
│   ├── tests/                    # Jest + Supertest tests
│   ├── .env.example
│   └── package.json
├── ai-service/                   # Python FastAPI AI/ML Service (Port 8000)
│   ├── dataset/intents.json      # 19-intent NLP dataset
│   ├── models/                   # intent_model.joblib, vectorizer.joblib, demand_model.joblib, noshow_model.joblib, metrics.json
│   ├── tests/                    # Pytest suite
│   ├── main.py                   # FastAPI endpoints (/health, /predict, /semantic-search, /doctor-discovery, /demand-forecast, /no-show-risk, /metrics)
│   ├── train_model.py            # Trains & evaluates all ML models
│   ├── predict.py                # Inference + medical safety guardrails
│   ├── preprocessing.py          # Text normalization & stopword filtering
│   └── requirements.txt
├── README.md                     # Complete setup & execution guide
├── INTERN_TASKS.md               # Remaining 25% intern task specifications
├── WORKFLOW_TEST_CASES.md        # Manual E2E verification checklist
├── PROJECT_COMPLETION_STATUS.md  # 75% vs 25% breakdown
├── INTERN_BUG_REPORT.md          # Blank bug reporting template
├── INTERN_DAILY_WORK_REPORT.md   # Blank daily report template
├── KNOWN_LIMITATIONS.md          # Intentional 75% boundaries
└── ENTERPRISE_75_PERCENT_IMPLEMENTATION_REPORT.md
```

---

## 5. Step-by-Step Setup & Startup Guide (Windows)

### Step 1: Start MongoDB
1. Open Windows **Services** (`services.msc`) and ensure **MongoDB Server** is **Running** on port `27017`.
2. (Optional) Open **MongoDB Compass** and connect to `mongodb://127.0.0.1:27017`.
3. The database name is `hospital_management`.

### Step 2: Backend Setup – Terminal 1

```powershell
cd backend
npm install
Copy-Item .env.example .env
npm run seed
npm run dev
```

- `npm run seed` populates the database with fictional enterprise sample data (skips automatically if data exists; use `npx ts-node src/seeders/seed.ts --force` to reset).
- Backend runs on **http://localhost:5000**
- Health check: **http://localhost:5000/api/v1/health**
- Swagger API Docs: **http://localhost:5000/api-docs**
- Run backend tests: `npm test` | Build TypeScript: `npm run build`

**Backend `.env` (`backend/.env`):**
```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/hospital_management
JWT_ACCESS_SECRET=dev_enterprise_access_secret_2026
JWT_REFRESH_SECRET=dev_enterprise_refresh_secret_2026
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
AI_SERVICE_URL=http://127.0.0.1:8000
AI_INTERNAL_KEY=medcare_internal_ai_key_2026
FRONTEND_URL=http://localhost:5173
```

### Step 3: Python AI/ML Setup – Terminal 2

```powershell
cd ai-service
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python train_model.py
python -m uvicorn main:app --reload --port 8000
```

- AI Service runs on **http://localhost:8000**
- Health check: **http://localhost:8000/health**
- FastAPI Swagger Docs: **http://localhost:8000/docs**
- Run AI tests: `python -m pytest`
- *Note:* You only need to re-run `python train_model.py` when you edit `dataset/intents.json`.

### Step 4: Frontend Setup – Terminal 3

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

- Frontend runs on **http://localhost:5173**
- `frontend/.env` uses: `VITE_API_BASE_URL=http://localhost:5000/api/v1`
- Production build check: `npm run build`

---

## 6. One-Time Setup vs Daily Startup

### One-Time Setup (First Time Only)
- Start MongoDB service.
- `cd backend; npm install; Copy-Item .env.example .env; npm run seed`
- `cd ai-service; python -m venv venv; .\venv\Scripts\Activate.ps1; pip install -r requirements.txt; python train_model.py`
- `cd frontend; npm install; Copy-Item .env.example .env`

### Daily Startup (Keep 3 Terminals Open)
1. Ensure MongoDB service is running.
2. **Terminal 1:** `cd backend; npm run dev`
3. **Terminal 2:** `cd ai-service; .\venv\Scripts\Activate.ps1; python -m uvicorn main:app --reload --port 8000`
4. **Terminal 3:** `cd frontend; npm run dev`
5. Open **http://localhost:5173** in your browser.

---

## 7. Development Login Credentials

| Role | Email | Password | Login URL |
| :--- | :--- | :--- | :--- |
| **Super Administrator** | `superadmin@medcarehospital.org` | `SuperAdmin@123` | `http://localhost:5173/login` |
| **Hospital Administrator** | `admin.central@medcarehospital.org` | `Admin@123` | `http://localhost:5173/login` |
| **Receptionist** | `reception.central@medcarehospital.org` | `Reception@123` | `http://localhost:5173/login` |
| **Doctor** | `dr.sarah.chen@medcarehospital.org` | `Doctor@123` | `http://localhost:5173/login` |
| **Patient** | `john.doe@example.com` | `Patient@123` | `http://localhost:5173/login` |

*(You can also click the quick-fill buttons on the `/login` page.)*

---

## 8. Common Errors & Troubleshooting

| Error | Cause & Fix |
| :--- | :--- |
| **`ECONNREFUSED 127.0.0.1:27017`** | MongoDB Windows service is stopped. Start `MongoDB Server` in Windows Services. |
| **PowerShell `Activate.ps1` blocked** | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, then re-activate `.\venv\Scripts\Activate.ps1`. |
| **Missing `.env` / `undefined` env vars** | Run `Copy-Item .env.example .env` in `backend/` and `frontend/`. |
| **CORS error in browser** | Ensure `FRONTEND_URL=http://localhost:5173` in `backend/.env` and restart backend. |
| **AI Service Offline / Fallback Mode** | Start Terminal 2 (`uvicorn main:app --reload --port 8000`). Appointment booking continues working normally even if AI is offline. |
| **Invalid login credentials** | Run `npm run seed` in `backend/` and use the credentials in Section 7. |

---

## 9. Intern Verification & Remaining Tasks (25% Scope)

- Follow [WORKFLOW_TEST_CASES.md](./WORKFLOW_TEST_CASES.md) to test all 5 roles, pages, and APIs.
- Complete the 10 reserved tasks in [INTERN_TASKS.md](./INTERN_TASKS.md) (look for `TODO: [INTERN TASK` comments).
- Log actual findings in [INTERN_BUG_REPORT.md](./INTERN_BUG_REPORT.md) and [INTERN_DAILY_WORK_REPORT.md](./INTERN_DAILY_WORK_REPORT.md).
