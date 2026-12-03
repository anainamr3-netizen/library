import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import serviceAccount from "../serviceAccountKey.json";

initializeApp({
  credential: cert(serviceAccount as any),
});

const db = getFirestore();

const HEADERS = {
  "User-Agent": "OpenShelfBot/1.0 (https://library-jiq5.vercel.app; admin@openshelf.local)",
  Accept: "application/json",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const GENERIC_AUTHORS = new Set([
  "",
  "classic author",
  "unknown",
  "anonymous",
  "ക്ലാസിക് രചയിതാവ്",
  "क्लासिक लेखक",
]);

async function fetchWikipediaAuthor(
  name: string,
  lang: "en" | "ml" | "hi"
): Promise<{ photoUrl: string | null; bio: string | null } | null> {
  const slug = encodeURIComponent(name.trim().replace(/\s+/g, "_"));
  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${slug}`;

  try {
    await sleep(150);
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.type === "disambiguation") return null;

    const photoUrl: string | null = data.thumbnail?.source || null;
    const bio: string | null = data.extract ? data.extract.slice(0, 320) : null;
    if (photoUrl || bio) return { photoUrl, bio };
  } catch {
    return null;
  }
  return null;
}

async function fetchOpenLibraryPhoto(name: string): Promise<string | null> {
  try {
    await sleep(200);
    const res = await fetch(
      `https://openlibrary.org/search/authors.json?q=${encodeURIComponent(name)}&limit=1`,
      { headers: HEADERS }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const olid: string | undefined = data.docs?.[0]?.key;
    if (!olid) return null;

    const photoUrl = `https://covers.openlibrary.org/a/olid/${olid}-M.jpg?default=false`;
    const check = await fetch(photoUrl, { method: "HEAD", headers: HEADERS });
    return check.ok ? photoUrl : null;
  } catch {
    return null;
  }
}

async function main() {
  console.log("=== BUILDING AUTHORS COLLECTION ===");
  const booksSnap = await db.collection("books").get();

  // Group books by canonical author name
  const authorMap = new Map<string, { name: string; count: number; languages: Set<string> }>();

  for (const docSnap of booksSnap.docs) {
    const data = docSnap.data();
    const rawName = (data.author || "").trim();
    if (GENERIC_AUTHORS.has(rawName.toLowerCase())) continue;

    const key = rawName.toLowerCase();
    const entry = authorMap.get(key) || {
      name: rawName,
      count: 0,
      languages: new Set<string>(),
    };
    entry.count += 1;
    if (data.language) entry.languages.add(data.language);
    authorMap.set(key, entry);
  }

  console.log(`Found ${authorMap.size} unique named authors. Fetching portraits & bios...\n`);

  let saved = 0;

  for (const [key, info] of authorMap) {
    // Try English Wikipedia first, then Malayalam/Hindi Wikipedia if applicable
    const langsToTry: ("en" | "ml" | "hi")[] = ["en"];
    if (info.languages.has("ml")) langsToTry.unshift("ml");
    if (info.languages.has("hi")) langsToTry.unshift("hi");

    let photoUrl: string | null = null;
    let bio: string | null = null;

    for (const lang of langsToTry) {
      const wiki = await fetchWikipediaAuthor(info.name, lang);
      if (wiki) {
        if (!photoUrl && wiki.photoUrl) photoUrl = wiki.photoUrl;
        if (!bio && wiki.bio) bio = wiki.bio;
        if (photoUrl && bio) break;
      }
    }

    if (!photoUrl) {
      photoUrl = await fetchOpenLibraryPhoto(info.name);
    }

    const docId = key.replace(/[^a-z0-9\p{L}]+/gu, "-").replace(/^-|-$/g, "");
    await db.collection("authors").doc(docId).set(
      {
        name: info.name,
        photoUrl,
        bio,
        bookCount: info.count,
        languages: Array.from(info.languages),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    saved++;
    console.log(
      `[${saved}/${authorMap.size}] ${info.name} (${info.count} books) | Photo: ${photoUrl ? "YES" : "NO"}`
    );
  }

  console.log(`\n=== DONE! Saved ${saved} authors to Firestore ===`);
}

main();