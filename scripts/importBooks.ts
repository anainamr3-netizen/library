import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import serviceAccount from "../serviceAccountKey.json";

initializeApp({
  credential: cert(serviceAccount as any),
});

const db = getFirestore();

function cleanGutenbergText(rawText: string): string {
  const startMatch = rawText.match(/\*\*\* START OF (THE|THIS) PROJECT GUTENBERG EBOOK .* \*\*\*/i);
  const endMatch = rawText.match(/\*\*\* END OF (THE|THIS) PROJECT GUTENBERG EBOOK .* \*\*\*/i);

  let text = rawText;
  if (startMatch && startMatch.index !== undefined) {
    text = text.slice(startMatch.index + startMatch[0].length);
  }
  if (endMatch && endMatch.index !== undefined) {
    text = text.slice(0, endMatch.index);
  }
  return text.trim();
}

function mapCategory(subjects: string[]): string {
  const joined = subjects.join(" ").toLowerCase();
  if (joined.includes("science fiction")) return "Sci-Fi";
  if (joined.includes("horror") || joined.includes("gothic")) return "Horror";
  if (joined.includes("detective") || joined.includes("mystery")) return "Mystery";
  if (joined.includes("romance")) return "Romance";
  if (joined.includes("philosophy")) return "Philosophy";
  if (joined.includes("adventure")) return "Adventure";
  return "Classic";
}

// 1. Delete any broken books containing HTML error/maintenance pages
async function cleanupBrokenBooks() {
  console.log("Scanning for broken HTML/maintenance imports...");
  const snapshot = await db.collection("books").get();
  let deleted = 0;

  for (const doc of snapshot.docs) {
    const content: string = doc.data().content || "";
    if (
      content.includes("<!DOCTYPE html>") ||
      content.includes("Temporarily Down for Maintenance") ||
      content.length < 1500
    ) {
      await doc.ref.delete();
      deleted++;
      console.log(`Deleted broken entry: ${doc.data().title}`);
    }
  }
  console.log(`Cleanup finished. Removed ${deleted} broken entries.\n`);
}

// 2. Import only real, verified plain-text books
async function importBooks(pagesToFetch = 1) {
  await cleanupBrokenBooks();

  let url: string | null = "https://gutendex.com/books?languages=en&sort=popular";
  let importedCount = 0;

  for (let page = 1; page <= pagesToFetch && url; page++) {
    console.log(`Fetching page ${page}...`);
    const res = await fetch(url);
    const data: any = await res.json();
    url = data.next;

    for (const book of data.results) {
      const txtUrl =
        book.formats["text/plain; charset=utf-8"] ||
        book.formats["text/plain; charset=us-ascii"] ||
        book.formats["text/plain"];

      if (!txtUrl) continue;

      try {
        const textRes = await fetch(txtUrl);
        if (!textRes.ok) continue;

        const rawText = await textRes.text();

        // Reject HTML pages, maintenance notices, or suspiciously short files
        if (
          rawText.trim().startsWith("<!DOCTYPE") ||
          rawText.trim().startsWith("<html") ||
          rawText.includes("Temporarily Down for Maintenance") ||
          rawText.length < 3000
        ) {
          console.log(`Skipped "${book.title}" (server returned maintenance/HTML page)`);
          continue;
        }

        const cleanContent = cleanGutenbergText(rawText);

        if (Buffer.byteLength(cleanContent, "utf8") > 950_000) {
          console.log(`Skipped "${book.title}" (exceeds 1MB Firestore limit)`);
          continue;
        }

        const authorName =
          book.authors?.[0]?.name?.split(", ").reverse().join(" ") || "Unknown Author";

        await db.collection("books").add({
          title: book.title,
          author: authorName,
          category: mapCategory(book.subjects || []),
          content: cleanContent,
          createdAt: Timestamp.now(),
        });

        importedCount++;
        console.log(`Imported (${importedCount}): ${book.title} by ${authorName}`);
      } catch (err) {
        console.error(`Failed to import ${book.title}:`, err);
      }
    }
  }

  console.log(`Done! Imported ${importedCount} verified books.`);
}

importBooks(1);
