# QR Album — QR-Based Digital Flip Album Platform

A full-stack MEAN-based web platform (**Angular**, **Node.js**, **Express.js**, **MongoDB Atlas / Mongoose**, **Cloudinary**, **StPageFlip**, and **QRCode**) that lets users create, organize, and share interactive digital flipbook photo albums via unique QR codes.

## Features

- **Email OTP Authentication & Multi-Client SaaS**: Customers sign in with a 6-digit email OTP (logs to console / dev banner when SMTP is not configured). Each customer has an isolated dashboard and albums.
- **Per-Customer or Platform Cloudinary Storage**: Supports platform-wide Cloudinary credentials or per-customer Cloudinary credentials encrypted at rest (`AES-256-GCM`) on the backend—secrets are never exposed to Angular. Falls back to local `backend/uploads/` in development when Cloudinary is not configured.
- **Album & Photo Management**: Create albums with custom titles, subtitles, event dates, dedications, and themes (`classic-ivory`, `midnight-gold`, `rose-blush`, `sage-garden`). Upload multiple photos, reorder pages, edit captions, and choose a cover photo.
- **Interactive StPageFlip Viewer**: Public route (`/album/:slug`) renders a realistic page-turning flipbook with front cover, dedication page, photo pages, ending page, keyboard/button controls, and mobile swipe support.
- **QR Code Sharing**: Automatically generates a unique public URL and downloadable PNG QR code for every album.

## Project Structure

```
qralbum/
├── backend/                 # Node.js + Express + Mongoose API
│   ├── src/
│   │   ├── config/          # MongoDB connection
│   │   ├── controllers/     # Auth & Album controllers
│   │   ├── middleware/      # JWT auth & Multer upload
│   │   ├── models/          # User & Album Mongoose schemas
│   │   ├── routes/          # /api/auth & /api/albums routes
│   │   ├── services/        # Cloudinary/local storage & Email OTP
│   │   └── utils/           # AES-256-GCM encryption & OTP helpers
│   ├── tests/               # Node built-in unit tests
│   └── .env.example
├── frontend/                # Angular 19 standalone app + StPageFlip
│   ├── src/app/
│   │   ├── guards/          # Auth route guard
│   │   ├── interceptors/    # JWT bearer interceptor
│   │   ├── models/          # TypeScript interfaces
│   │   ├── pages/           # Login, Dashboard, AlbumEditor, FlipbookViewer
│   │   └── services/        # AuthService & AlbumService
│   └── vercel.json          # SPA rewrite rules for Vercel
└── render.yaml              # Render deployment blueprint for backend
```

## Local Development

### 1. Backend Setup

```bash
cd backend
cp .env.example .env
# Edit .env and set MONGODB_URI (and optionally Cloudinary / Brevo SMTP credentials)
npm install
npm run dev
```

#### Email OTP via Brevo SMTP (Free Tier)

1. Create a free account at [Brevo](https://www.brevo.com/) and verify your sender email address under **Senders, Domains & Dedicated IPs**.
2. Go to **SMTP & API → SMTP** and generate an SMTP key.
3. Set these variables in `backend/.env`:
   ```env
   SMTP_PROVIDER=brevo
   SMTP_HOST=smtp-relay.brevo.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=your-brevo-smtp-login
   SMTP_PASS=your-brevo-smtp-key
   SMTP_FROM=QR Album <your-verified-sender@example.com>
   ```
   *(If `SMTP_USER` / `SMTP_PASS` are left empty in development, OTPs are logged to the backend console.)*

Run backend unit tests:
```bash
cd backend
npm test
```

### 2. Frontend Setup

```bash
cd frontend
npm install
npm start
```

Open `http://localhost:4200` in your browser.

## Deployment

- **Frontend (Vercel)**: Deploy `frontend/` with build command `npm run build` and output directory `dist/qralbum-frontend/browser`. Update `frontend/src/environments/environment.prod.ts` with your Render backend URL.
- **Backend (Render)**: Use `render.yaml` with `rootDir: backend`, `npm install`, and `npm start`. Set `MONGODB_URI`, `FRONTEND_URL`, and optional `CLOUDINARY_*` / `SMTP_*` environment variables.
# qralbum
# qrAlbum
# QRAlbumP
# QRAlbumP
# QRAlbumP
# QRAlbumP
# QRAlbumP
# QRAlbumP
# QRAlbumP
# QRAlbumP
# QRAlbumP
# Echo
