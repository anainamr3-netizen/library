import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import serviceAccount from "../serviceAccountKey.json";

initializeApp({
  credential: cert(serviceAccount as any),
});

const db = getFirestore();

// Normalize title so "Frankenstein" and "Frankenstein; or, The Modern Prometheus" match
function getCanonicalKey(title: string, language: string): string {
  const base = title
    .split(/[;:(\[]/)[0]
    .replace(/\b(the|a|an)\b/gi, "")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase()
    .trim();
  return `${language}:${base}`;
}

// Convert Malayalam & Hindi number words in chapter headings to numeric order
function getChapterOrder(heading: string): number {
  const clean = heading.replace(/[-–—\s]/g, "").toLowerCase();

  // Check explicit digits (ASCII, Malayalam ൧-൯, Devanagari १-९)
  const asciiMatch = clean.match(/\d+/);
  if (asciiMatch) return parseInt(asciiMatch[0], 10);

  const mlWords: [string, number][] = [
    ["ആമുഖം", 0], ["മുഖവുര", 0],
    ["ഒന്ന്", 1], ["ഒന്നാം", 1], ["പ്രഥമ", 1],
    ["രണ്ട്", 2], ["രണ്ടാം", 2], ["ദ്വിതീയ", 2],
    ["മൂന്ന്", 3], ["മൂന്നാം", 3], ["തൃതീയ", 3],
    ["നാല്", 4], ["നാലാം", 4], ["ചതുർത്ഥ", 4],
    ["അഞ്ച്", 5], ["അഞ്ചാം", 5], ["പഞ്ചമ", 5],
    ["ആറ്", 6], ["ആറാം", 6], ["ഷഷ്ഠ", 6],
    ["ഏഴ്", 7], ["ഏഴാം", 7], ["സപ്തമ", 7],
    ["എട്ട്", 8], ["എട്ടാം", 8], ["അഷ്ടമ", 8],
    ["ഒമ്പത്", 9], ["ഒമ്പതാം", 9], ["നവമ", 9],
    ["പത്ത്", 10], ["പത്താം", 10], ["ദശമ", 10],
    ["പതിനൊന്ന്", 11], ["പന്ത്രണ്ട്", 12], ["പതിമൂന്ന്", 13],
    ["പതിനാല്", 14], ["പതിനഞ്ച്", 15], ["പതിനാറ്", 16],
    ["പതിനേഴ്", 17], ["പതിനെട്ട്", 18], ["പത്തൊമ്പത്", 19], ["ഇരുപത്", 20],
  ];

  const hiWords: [string, number][] = [
    ["भूमिका", 0], ["प्रस्तावना", 0],
    ["पहला", 1], ["प्रथम", 1], ["एक", 1],
    ["दूसरा", 2], ["द्वितीय", 2], ["दो", 2],
    ["तीसरा", 3], ["तृतीय", 3], ["तीन", 3],
    ["चौथा", 4], ["चतुर्थ", 4], ["चार", 4],
    ["पाँचवाँ", 5], ["पंचम", 5], ["पाँच", 5], ["पांच", 5],
    ["छठा", 6], ["षष्ठ", 6], ["छह", 6],
    ["सातवाँ", 7], ["सप्तम", 7], ["सात", 7],
    ["आठवाँ", 8], ["अष्टम", 8], ["आठ", 8],
    ["नौवाँ", 9], ["नवम", 9], ["नौ", 9],
    ["दसवाँ", 10], ["दशम", 10], ["दस", 10],
  ];

  for (const [word, num] of [...mlWords, ...hiWords]) {
    if (clean.includes(word)) return num;
  }

  return 999; // Unknown headings go after numbered chapters
}

function reorderChaptersInContent(content: string): { updated: string; changed: boolean } {
  // Split sections separated by "--- Heading ---"
  const parts = content.split(/\n*(?=--- [^\n]+ ---\n)/);
  if (parts.length < 2) return { updated: content, changed: false };

  const parsed = parts.map((block, originalIdx) => {
    const match = block.match(/^--- ([^\n]+) ---/);
    const heading = match ? match[1] : "";
    const order = heading ? getChapterOrder(heading) : -1;
    return { block: block.trim(), order, originalIdx };
  });

  const sorted = [...parsed].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return a.originalIdx - b.originalIdx;
  });

  const updated = sorted.map((s) => s.block).join("\n\n\n");
  return { updated, changed: updated !== content.trim() };
}

async function run() {
  console.log("=== CLEANING DUPLICATES & FIXING CHAPTER ORDER ===\n");
  const snap = await db.collection("books").get();

  const seen = new Map<string, { id: string; title: string; contentLen: number; isUserWork: boolean }>();
  let deletedCount = 0;
  let reorderedCount = 0;

  for (const docSnap of snap.docs) {
    const data = docSnap.data();
    const title: string = data.title || "";
    const language: string = data.language || "en";
    const content: string = data.content || "";
    const isUserWork = Boolean(data.authorId);

    // Never touch user-published stories
    if (isUserWork) continue;

    const key = getCanonicalKey(title, language);
    const existing = seen.get(key);

    if (existing) {
      // Keep the cleaner/shorter-titled edition (e.g. "Frankenstein" over "Frankenstein; or, The Modern Prometheus")
      const keepNew = title.length < existing.title.length && content.length > 10000;
      if (keepNew) {
        await db.collection("books").doc(existing.id).delete();
        console.log(`Deleted duplicate: "${existing.title}" (kept "${title}")`);
        seen.set(key, { id: docSnap.id, title, contentLen: content.length, isUserWork });
      } else {
        await db.collection("books").doc(docSnap.id).delete();
        console.log(`Deleted duplicate: "${title}" (kept "${existing.title}")`);
      }
      deletedCount++;
      continue;
    }

    seen.set(key, { id: docSnap.id, title, contentLen: content.length, isUserWork });

    // Fix out-of-order Malayalam/Hindi chapters
    if (language === "ml" || language === "hi") {
      const { updated, changed } = reorderChaptersInContent(content);
      if (changed) {
        await db.collection("books").doc(docSnap.id).update({ content: updated });
        reorderedCount++;
        console.log(`Fixed chapter order: "${title}" (${language.toUpperCase()})`);
      }
    }
  }

  console.log(`\nDONE! Deleted ${deletedCount} duplicates and fixed chapter order on ${reorderedCount} books.`);
}

run();
