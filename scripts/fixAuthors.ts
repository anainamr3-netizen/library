import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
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

function isGenericAuthor(author?: string): boolean {
  return GENERIC_AUTHORS.has((author || "").trim().toLowerCase());
}

// 1. Check Wikisource {{header | author = ... }} wikitext directly
async function lookupWikisourceAuthor(title: string, lang: string): Promise<string | null> {
  if (!["en", "ml", "hi"].includes(lang)) return null;
  const api = `https://${lang}.wikisource.org/w/api.php?action=parse&page=${encodeURIComponent(
    title
  )}&prop=wikitext&format=json`;

  try {
    await sleep(180);
    const res = await fetch(api, { headers: HEADERS });
    if (!res.ok) return null;
    const data = await res.json();
    const wikitext: string = data.parse?.wikitext?.["*"] || "";

    // Match | author = ... or | രചയിതാവ് = ... or | लेखक = ... inside {{header}}
    const match = wikitext.match(/\|\s*(?:author|രചയിതാവ്|लेखक)\s*=\s*([^\n|}]+)/i);
    if (!match?.[1]) return null;

    // Clean wiki links like [[Author:Edgar Allan Poe|Edgar Allan Poe]] -> Edgar Allan Poe
    const cleaned = match[1]
      .replace(/\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/g, "$1")
      .replace(/\{\{[^}]+\}\}/g, "")
      .replace(/<[^>]+>/g, "")
      .trim();

    if (cleaned && !isGenericAuthor(cleaned) && cleaned.length < 80) {
      return cleaned;
    }
  } catch {
    return null;
  }
  return null;
}

// 2. Fallback: Query Open Library Search API by exact title
async function lookupOpenLibraryAuthor(title: string): Promise<string | null> {
  const cleanTitle = title.split(/[;:(\[/|]/)[0].trim();
  const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(
    cleanTitle
  )}&fields=title,author_name&limit=3`;

  try {
    await sleep(250);
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) return null;
    const data = await res.json();
    const docs: any[] = data.docs || [];

    for (const doc of docs) {
      const candidateTitle = (doc.title || "").toLowerCase();
      if (
        candidateTitle === cleanTitle.toLowerCase() ||
        candidateTitle.includes(cleanTitle.toLowerCase())
      ) {
        const author = doc.author_name?.[0];
        if (author && !isGenericAuthor(author)) {
          return author.trim();
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function main() {
  console.log("=== SCANNING FOR GENERIC AUTHORS ===");
  const snap = await db.collection("books").get();
  const targets = snap.docs.filter((d) => isGenericAuthor(d.data().author));

  console.log(`Found ${targets.length} books with generic author names out of ${snap.size} total.\n`);

  let updated = 0;

  for (const docSnap of targets) {
    const data = docSnap.data();
    const title: string = data.title || "";
    const lang: string = data.language || "en";

    let foundAuthor = await lookupWikisourceAuthor(title, lang);
    if (!foundAuthor) {
      foundAuthor = await lookupOpenLibraryAuthor(title);
    }

    if (foundAuthor) {
      await docSnap.ref.update({ author: foundAuthor });
      updated++;
      console.log(`[FIXED ${updated}/${targets.length}] "${title}" (${lang}) -> ${foundAuthor}`);
    } else {
      console.log(`[SKIP] "${title}" (${lang}) — no confident match`);
    }
  }

  console.log(`\n=== DONE! Updated ${updated} of ${targets.length} books ===`);
}

main();
