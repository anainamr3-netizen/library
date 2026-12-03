# OpenShelf

A multilingual digital library and indie publishing web application for public-domain classics and original works in **English**, **Malayalam**, and **Hindi**.

**Live Demo:** https://library-jiq5.vercel.app/

## Features
- **Book-Style Mobile Reader:** Clean pagination, adjustable font sizes, dark/light matte themes, automatic page progress tracking, and saved bookmarks.
- **Multilingual Shelves:** Instant language filtering across English, Malayalam, and Hindi public-domain literature.
- **Indie Publishing & Community:** Google sign-in for authors to publish original stories, poems, or essays, plus reader ratings and notes.
- **Fast Shelf Loading:** Paginated Firestore metadata queries paired with `localStorage` cache hydration.

## Tech Stack
- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS
- **Backend & Auth:** Firebase Firestore & Google Authentication
- **Deployment:** Vercel

## Local Development
```bash
npm install
npm run dev
