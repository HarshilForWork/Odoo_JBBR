<div align="center">

# 💬 StackIt

### _Ask. Answer. Solved._

**A minimal Q&A forum with rich-text posts, voting, accepted answers, live notifications and an admin dashboard.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-stackit--jbbr.vercel.app-orange?style=for-the-badge)](https://stackit-jbbr.vercel.app)
![Next.js](https://img.shields.io/badge/Frontend-Next.js%2014-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![Express](https://img.shields.io/badge/Backend-Express-404D59?style=for-the-badge&logo=express&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Realtime-Socket.IO-010101?style=for-the-badge&logo=socketdotio&logoColor=white)

> **Hackathon project running as a demo.** Data is shared by all visitors and wipes every two hours, so don't post anything you care about or use a real password.

</div>

---

## 📐 Architecture

```mermaid
flowchart TB
    WEB["🖥️ Browser<br/>Next.js 14 · Tailwind · React Quill"]

    subgraph VERCEL["▲ Vercel — one domain"]
        FRONT["frontend service<br/>Next.js"]
        subgraph BACK["backend service (container)"]
            ROUTES["Express REST API<br/>/api/auth · /api/questions · /api/answers<br/>/api/notifications · /api/admin · /api/announcements"]
            SOCKET["Socket.IO<br/>live questions, answers, notifications"]
            MEM["In-memory MongoDB<br/>Mongoose models"]
        end
    end

    REDIS[("Upstash Redis<br/>shared snapshot, 2 h expiry")]

    WEB --> FRONT
    WEB --> ROUTES
    WEB <-. "websocket" .-> SOCKET
    ROUTES --> MEM
    ROUTES --> SOCKET
    MEM <-- "load before request,<br/>save after write" --> REDIS
```

**Stack at a glance:**

| Layer    | Technology                                                                    |
| -------- | ----------------------------------------------------------------------------- |
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS, Framer Motion, React Quill |
| Backend  | Node.js 22, Express, Socket.IO, Multer, sanitize-html                         |
| Data     | MongoDB with Mongoose (in-memory for the demo), Upstash Redis                 |
| Auth     | JWT, bcrypt-hashed passwords                                                  |
| Hosting  | Vercel (frontend + backend container)                                         |

---

## ✨ Core Features

### 🏠 Question Feed

<img src="readme/home.png" alt="Question feed" width="100%">

- Newest and Unanswered views, search, tags and pagination
- New questions appear without a reload
- Solved questions are marked at a glance

### 🗳️ Answers, Votes and Accepting

<img src="readme/question.png" alt="Question with an accepted answer" width="100%">

- Upvote and downvote questions and answers
- The question author can accept one answer
- Authors can edit or delete their posts, and edited posts are labelled
- Live notifications for new answers, votes and accepted answers

### ✍️ Rich-Text Posting

<img src="readme/ask.png" alt="Ask a question form" width="100%">

Formatted text, up to 5 tags, and up to 5 images (PNG, JPEG, GIF or WebP, 4MB total).

### 🛡️ Admin Dashboard

<img src="readme/admin.png" alt="Admin dashboard" width="100%">

- Platform statistics and top contributors
- Ban or unban users and change roles
- Delete questions and answers
- Send announcements to everyone

---

## 🗺️ User Flow

```
   Log in (demo button, new email, or existing account)
                        │
          ┌─────────────┴──────────────┐
          │                            │
        User                         Admin
          │                            │
   Browse / search feed          Dashboard: stats
          │                            │
   Ask a question  ──┐           Moderate users and posts
          │          │                 │
   Others answer  ◄──┘           Send announcements
          │
   Get notified live → vote → accept the best answer → Solved ✓
```

---

## 🚀 Local Setup

Needs Node.js 22.

```bash
git clone https://github.com/HarshilForWork/Odoo_JBBR.git
cd Odoo_JBBR
npm run setup   # installs everything and creates backend/.env
npm run dev     # frontend http://localhost:3000, backend http://localhost:5001
```

The first backend start downloads a MongoDB binary. To keep your data between restarts, set `MONGODB_URI` in `backend/.env`.

Tests, from `backend/`:

```bash
npm run test:store   # failed saves are reported, no server needed
npm run smoke        # end-to-end API check against a running server (writes test data)
```

The smoke test needs the server started without `MONGODB_URI`, and with `ADMIN_EMAIL=admin@test.io ADMIN_PASSWORD=admin-pass-1`.

## 📦 Deploy

One Vercel project: [vercel.json](vercel.json) defines `frontend` and `backend` as services, and the backend is built from [backend/Dockerfile](backend/Dockerfile).

```bash
vercel integration add upstash/upstash-kv   # once, for shared data
vercel deploy --prod
```

## 🔑 Settings (`backend/.env`)

| Variable                               | Needed for                                              |
| -------------------------------------- | ------------------------------------------------------- |
| `JWT_SECRET`                           | Required                                                |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`        | Your private admin account                              |
| `MONGODB_URI`                          | Optional, to keep data. Ignored when Redis is connected |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared data; set by the Upstash integration             |
| `DATA_TTL_SECONDS`                     | Wipe interval, default 7200                             |
| `CLIENT_URL`                           | Only if the frontend is hosted on another domain        |

The demo accounts are `demo@stackit.app` / `demo1234` and `demo-admin@stackit.app` / `demoadmin1234`. They are public and are only seeded in demo mode.

<div align="center">

**🌐 Live at [stackit-jbbr.vercel.app](https://stackit-jbbr.vercel.app)**

</div>
