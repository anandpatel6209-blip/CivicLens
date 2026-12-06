<img width="1882" height="903" alt="Screenshot 2026-12-06 163846" src="https://github.com/user-attachments/assets/755bc121-3c6a-4cd5-9bd5-7b8b212e162c" />
<img width="1877" height="817" alt="image" src="https://github.com/user-attachments/assets/8253efd4-f477-4eeb-a4eb-6508e52a958e" />
<img width="1880" height="811" alt="image" src="https://github.com/user-attachments/assets/d785820e-deaa-48e3-8d92-37c9f54804c9" />
<img width="1901" height="896" alt="image" src="https://github.com/user-attachments/assets/e0bc5400-9fca-4793-9065-9348f933a2f7" />


# CivicLens

**See it. Report it. Track it. Fix it.**

CivicLens is an AI-powered civic issue reporting and municipal resolution platform. Citizens photograph public infrastructure problems (potholes, damaged roads, broken electric poles, garbage dumping, overflowing drains, water leakage, streetlight outages) with GPS coordinates, Google Gemini Vision analyzes and structures the complaint on the backend, a 5 km geospatial + multi-signal engine flags probable duplicates before submission, and authorized government staff triage, assign, and resolve issues with proof-of-resolution photos and an immutable audit trail.

---

## Architecture & Tech Stack

- **Frontend:** React.js 19, Vite, JavaScript, Tailwind CSS v4, React Router, Leaflet + OpenStreetMap, Lucide Icons
- **Backend:** Python, Django 6, Django REST Framework, SimpleJWT, `django-filter`, `drf-spectacular` (OpenAPI/Swagger)
- **Database:** PostgreSQL + PostGIS (`ST_DWithin` / `ST_Distance` geography queries with GiST index) for production; SQLite with bounding-box pre-filter + spherical Haversine fallback for local development
- **AI Integration:** Official Google Gen AI SDK (`google-genai`) using a configurable vision model (default `gemini-3.5-flash-lite`) via backend-only `GEMINI_API_KEY`
- **Image Processing & Similarity:** Pillow (validation, safe re-encoding, EXIF GPS extraction) + OpenCV/NumPy (64-bit dHash perceptual hash, 32-bin HSV histogram, 4×4 Sobel edge descriptor) + optional Gemini embeddings
- **Storage:** Local `media/` for development; S3-compatible cloud storage toggle (`USE_CLOUD_STORAGE=True`) for production

---

## Core Database Models

Located in [accounts/models.py](backend/accounts/models.py) and [issues/models.py](backend/issues/models.py):

1. `User` — Custom `AbstractUser` with explicit roles (`CITIZEN`, `STAFF`, `ADMIN`), unique email, and contact number.
2. `CitizenProfile` — Ward/neighborhood, city, notification preference, trust score, and verified report counter.
3. `Department` — Municipal departments (`ROADS`, `ELECTRICAL`, `SANITATION`, `DRAINAGE`, `WATER`, `GENERAL`) with SLA hours.
4. `GovernmentStaff` — Authorized staff accounts linked to a `Department`, employee ID, designation, and duty zone.
5. `CivicIssue` — Canonical civic problem (`tracking_id` like `CL-2026-0001`), category, severity, status, GPS coordinates, AI metadata, and counters.
6. `IssueReport` — Individual citizen submission records (preserves separate reporter submissions even when linked to a canonical duplicate).
7. `IssueImage` — Citizen photos (`REPORT_PHOTO`), pre-submit analysis uploads (`AI_PREVIEW`), and staff resolution evidence (`PROOF_OF_RESOLUTION`), with stored `visual_signature`.
8. `DuplicateGroup` — Groups confirmed duplicate reports under a canonical `CivicIssue`.
9. `IssueConfirmation` — Unique per `(issue, user)` citizen community verifications (`STILL_EXISTS` / `REPORTED_FIXED`).
10. `Assignment` — History of department and field officer assignments.
11. `StatusHistory` — Immutable audit trail of all official status transitions, assignments, merges, and proofs.

---

## Gemini Vision Integration & Fallback Behavior

- `GEMINI_API_KEY` is read strictly on the backend from environment variables / `backend/.env` and **never exposed to the frontend**.
- Endpoint `POST /api/issues/analyze-image/` requests strict JSON matching `CivicIssueAnalysisSchema`:
  - `is_civic_issue`, `is_clear_image`, `issue_type`, `title`, `description`, `severity`, `department`, `recommended_action`, `confidence`, `rejection_reason`.
- Non-civic photos (selfies, indoor scenes) and blurry/obstructed images are flagged (`FLAGGED_UNCLEAR`) and blocked from creating false complaints.
- If `GEMINI_API_KEY` is missing, rate-limited (429), timed out, or returns invalid output:
  - CivicLens **never invents fake AI results**.
  - It activates a **manual reporting fallback** and clearly labels the saved report as **`AWAITING_AI` ("Awaiting AI Analysis")**.
  - Staff can later click **"Run Gemini Inspection"** once the API key is configured.

---

## 5 km Geospatial & Multi-Signal Duplicate Detection

1. **Spatial Filter (5 km):**
   - On PostgreSQL + PostGIS (`USE_POSTGIS=True`): uses `ST_DWithin` and `ST_Distance` on `ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography` backed by a GiST index (`0002_postgis_geography_index.py`).
   - On SQLite local development: uses a latitude/longitude bounding-box pre-filter followed by exact spherical Haversine distance (`<= 5.0 km`).
2. **Multi-Signal Scoring (`issues/services/duplicate_detector.py`):**
   - Never treats two issues as duplicates merely because they fall within 5 km.
   - Evaluates **Category Compatibility** (incompatible categories like `POTHOLE` vs `GARBAGE` are excluded), **Visual Similarity** (dHash + HSV color + Sobel edge grid + optional Gemini embedding), **Text Similarity** (token Jaccard + word bigrams + char 3-grams), and **Spatial Proximity**.
3. **Possible vs Confirmed Duplicates:**
   - Pre-submit matches are clearly presented as *Possible Duplicate* / *High-Confidence Possible Duplicate* with score breakdowns.
   - Only when a citizen chooses **"Link to This Issue"** (or staff merges) is it confirmed inside a `DuplicateGroup` while preserving each citizen's `IssueReport`.

---

## Local Setup & Running

### 1. Environment Configuration

Copy `.env.example` to `backend/.env` (a local development `backend/.env` with SQLite fallback is already provided without real API keys).

To enable live Gemini Vision inspection, set your key in `backend/.env`:
```env
GEMINI_API_KEY=your-google-ai-studio-api-key
GEMINI_MODEL=gemini-3.5-flash-lite
```

To use PostgreSQL + PostGIS in production:
```env
USE_POSTGRES=True
USE_POSTGIS=True
POSTGRES_DB=civiclens
POSTGRES_USER=postgres
POSTGRES_PASSWORD=your-password
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
```

### 2. Backend Setup

```bash
cd backend
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_demo_data
python manage.py runserver 127.0.0.1:8000
```

Interactive OpenAPI/Swagger docs are available at `http://127.0.0.1:8000/api/docs/`.

### 3. Frontend Setup

```bash
cd frontend
cp .env.example .env   # Uses /api via Vite proxy to http://127.0.0.1:8000
npm install
npm run dev
```

Open `http://localhost:5173/` (or `http://127.0.0.1:5173/`) in your browser.

---

## Demo Credentials (Seeded)

| Role | Username | Password | Notes |
| --- | --- | --- | --- |
| Citizen | `ananya_sharma` | `Citizen@1234` | Has seeded reports & trust score |
| Citizen | `rohan_patel` | `Citizen@1234` | Has linked duplicate report |
| Gov Admin | `civic_admin` | `Staff@1234` | Operations Lead across all depts |
| Gov Staff | `inspector_roads` | `Staff@1234` | Roads & Infrastructure Inspector |
| Gov Staff | `officer_water` | `Staff@1234` | Water Supply Engineer |

---

## Key REST API Endpoints

### Authentication & Profiles (`/api/auth/`)
- `POST /api/auth/register/` — Citizen registration (enforces `CITIZEN` role)
- `POST /api/auth/login/` — Citizen / general JWT login
- `POST /api/auth/staff/login/` — Government staff login (returns `403` for citizen accounts)
- `POST /api/auth/token/refresh/` — Refresh JWT access token
- `GET, PATCH /api/auth/me/` — Read or update authenticated profile
- `GET /api/auth/departments/` — List active municipal departments
- `GET /api/auth/staff-members/` — List active government staff (`IsGovernmentStaff`)

### Issues, AI, Geospatial & Confirmations (`/api/issues/`)
- `GET /api/issues/stats/public/` — Public KPI summary & AI configuration status
- `GET /api/issues/` — Filterable, searchable, paginated issue list (`category`, `severity`, `status`, `department`, `date_from`, `date_to`, `search`)
- `GET /api/issues/nearby/?lat=...&lng=...&radius_km=5` — Geospatial radius search
- `GET /api/issues/<id>/` — Full issue detail, images, AI analysis, duplicate reports, confirmations, audit trail
- `POST /api/issues/analyze-image/` — Validate image & run Gemini Vision inspection (or graceful `AWAITING_AI` fallback)
- `POST /api/issues/check-duplicates/` — 5 km multi-signal duplicate candidate scan
- `POST /api/issues/` — Submit new canonical issue or link to existing issue (`link_to_issue_id`)
- `POST /api/issues/<id>/confirm/` — Citizen `STILL_EXISTS` / `REPORTED_FIXED` confirmation
- `GET /api/issues/my-reports/` — Citizen's individual reports + full status timelines
- `GET /api/issues/citizen-summary/` — Citizen dashboard KPIs

### Government Staff Operations (`/api/staff/` — Requires `IsGovernmentStaff`)
- `GET /api/staff/overview/` — Total, pending, in-progress, resolved, high-priority, and category/department breakdowns
- `POST /api/staff/issues/<id>/assign/` — Assign department and/or staff officer
- `PATCH /api/staff/issues/<id>/status/` — Official status transition (`SUBMITTED`, `VERIFIED`, `ASSIGNED`, `IN_PROGRESS`, `RESOLVED`, `REJECTED`)
- `POST /api/staff/issues/<id>/resolution-proof/` — Upload proof-of-resolution photo + resolve
- `POST /api/staff/issues/<id>/retry-ai/` — Trigger Gemini AI inspection on `AWAITING_AI` issues
- `POST /api/staff/issues/<id>/merge-duplicate/` — Merge a duplicate issue into a canonical group

---

## Automated Tests

Run the full backend test suite (covering authentication, role boundaries, upload validation, Gemini structured JSON & fallback handling, 5 km geospatial filtering, multi-signal duplicate detection, citizen confirmations, and staff permissions):

```bash
cd backend
python manage.py test --verbosity=2
```

Build and verify the production frontend bundle:

```bash
cd frontend
npm run build
```

