import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import serviceAccount from "../serviceAccountKey.json";

initializeApp({
  credential: cert(serviceAccount as any),
});

const db = getFirestore();

type IndicLang = "ml" | "hi";

function cleanTitle(raw: string): string {
  return raw
    .replace(/\s*:\s*\$[a-z]\s*/gi, ": ")
    .replace(/\s*\$[a-z]\s*/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function htmlToCleanIndicText(html: string): string {
  return html
    .replace(/<div[^>]*class="[^"]*(ws-header|headertemplate|catlinks|mw-editsection|toc|navbox|ws-noexport)[^"]*"[^>]*>[\s\S]*?<\/div>/gi, "")
    .replace(/<table[^>]*>[\s\S]*?<\/table>/gi, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, "")
    .replace(/<\/(p|div|h[1-6]|li|br)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      if (code === 160) return " ";
      if (code === 8203 || code === 8204 || code === 8205 || code === 65279) return "";
      return String.fromCharCode(code);
    })
    .replace(/(&nbsp;|&#xA0;)/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/(&#39;|&apos;)/g, "'")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/[←→]/g, "")
    .replace(/https?:\/\/[^\s]+/gi, "")
    .replace(/\bwww\.[^\s]+/gi, "")
    .replace(/^.*(മീഡിയ\s*സഹായി|കേൾക്കാൻ കഴിയുന്നില്ലേ|ഇംഗ്ലീഷ് വിലാസം).*$/gm, "")
    .replace(/^.*(मीडिया सहायता|सुनने में समस्या).*$/gm, "")
    .replace(/^\s*(पीछे|आगे|पिछला|अगला|മുമ്പത്തേത്|അടുത്തത്)\s*$/gm, "")
    .replace(/^\s*\d{4,6}[^\n]+\n?/gm, "")
    .replace(/^[^\n]+\(\d{4}\)\s*(द्वारा|by)\s*[^\n]+\n?/gim, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isBlockedFragmentTitle(title: string): boolean {
  return (
    /^(അധ്യായം|ഭാഗം|ഖണ്ഡം|പർവ്വം|അദ്ധ്യായം|സൂചിക|ആമുഖം|അനുബന്ധം|താൾ)/.test(title) ||
    /^(अध्याय|भाग|सर्ग|काण्ड|परिच्छेद|अनुक्रमणिका|भूमिका|परिशिष्ट|पृष्ठ)/.test(title) ||
    /^(chapter|part|volume|index|contents|preface|appendix|page)\b/i.test(title) ||
    /^[0-9०-९൧-൯.\s\-–—]+$/.test(title)
  );
}

function inferGenre(title: string, content: string): string {
  const sample = `${title} ${content.slice(0, 400)}`;
  if (/(കവിത|ഗീതം|ശ്ലോകം|കാവ്യം|കീർത്തനം|പാട്ട്|कविता|गीत|दोहा|पद|काव्य|भजन|चालीसा)/.test(sample)) {
    return "Poetry";
  }
  return "Classic";
}

async function fetchWikisourcePage(lang: IndicLang, pageTitle: string): Promise<string | null> {
  const url = `https://${lang}.wikisource.org/w/api.php?action=parse&page=${encodeURIComponent(
    pageTitle
  )}&prop=text&format=json&origin=*`;

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "OpenShelfLibrary/1.0 (educational project)" },
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const html: string | undefined = data?.parse?.text?.["*"];
    return html ? htmlToCleanIndicText(html) : null;
  } catch {
    return null;
  }
}

async function fetchAssembledMultiChapterBook(
  lang: IndicLang,
  rootTitle: string
): Promise<string | null> {
  const prefixUrl = `https://${lang}.wikisource.org/w/api.php?action=query&list=allpages&apprefix=${encodeURIComponent(
    rootTitle + "/"
  )}&apnamespace=0&aplimit=60&format=json&origin=*`;

  try {
    const res = await fetch(prefixUrl, {
      headers: { "User-Agent": "OpenShelfLibrary/1.0 (educational project)" },
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const subpages: string[] = (data?.query?.allpages || []).map((p: any) => p.title);

    if (subpages.length < 2) return null;
    subpages.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    const chunks: string[] = [];
    let totalBytes = 0;

    for (const sub of subpages.slice(0, 35)) {
      const partHeading = sub.split("/").pop()?.trim() || "";
      const text = await fetchWikisourcePage(lang, sub);
      if (!text || text.length < 200) continue;

      const section = partHeading ? `--- ${partHeading} ---\n\n${text}` : text;
      const sectionBytes = Buffer.byteLength(section, "utf8");
      if (totalBytes + sectionBytes > 920_000) break;

      chunks.push(section);
      totalBytes += sectionBytes;
    }

    const combined = chunks.join("\n\n\n").trim();
    return combined.length >= 1200 ? combined : null;
  } catch {
    return null;
  }
}

async function trySaveCandidates(
  lang: IndicLang,
  rawTitles: string[],
  existingTitles: Set<string>,
  remainingQuota: number
): Promise<number> {
  let saved = 0;
  const defaultAuthor =
    lang === "ml"
      ? "മലയാള സാഹിത്യം (Malayalam Classic)"
      : "हिन्दी साहित्य (Hindi Classic)";

  const roots = Array.from(
    new Set(rawTitles.map((t) => (t.includes("/") ? t.split("/")[0] : t)))
  );

  for (const rawRoot of roots) {
    if (saved >= remainingQuota) break;

    const bookTitle = cleanTitle(rawRoot);
    if (!bookTitle || bookTitle.length < 2) continue;
    if (isBlockedFragmentTitle(bookTitle)) continue;
    if (existingTitles.has(bookTitle)) continue;

    let finalContent = await fetchWikisourcePage(lang, bookTitle);

    if (!finalContent || finalContent.length < 600) {
      const assembled = await fetchAssembledMultiChapterBook(lang, bookTitle);
      if (assembled) {
        finalContent = assembled;
      }
    }

    if (!finalContent || finalContent.length < 600) continue;
    if (Buffer.byteLength(finalContent, "utf8") > 940_000) continue;

    const genre = inferGenre(bookTitle, finalContent);

    await db.collection("books").add({
      title: bookTitle,
      author: defaultAuthor,
      category: genre,
      language: lang,
      content: finalContent,
      createdAt: Timestamp.now(),
    });

    existingTitles.add(bookTitle);
    saved++;
    console.log(`[${lang.toUpperCase()}] +${saved} (${genre}): ${bookTitle}`);
  }

  return saved;
}

async function importByAlphabetJumps(
  lang: IndicLang,
  startLetters: string[],
  targetTotalNew: number,
  existingTitles: Set<string>
): Promise<number> {
  let totalAdded = 0;

  // 1. Jump straight to major Malayalam & Hindi starting letters (skips 0-9 / punctuation!)
  for (const letter of startLetters) {
    if (totalAdded >= targetTotalNew) break;
    const url = `https://${lang}.wikisource.org/w/api.php?action=query&list=allpages&apfrom=${encodeURIComponent(
      letter
    )}&apnamespace=0&apfilterredir=nonredirects&aplimit=60&format=json&origin=*`;

    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "OpenShelfLibrary/1.0 (educational project)" },
      });
      if (!res.ok) continue;
      const data: any = await res.json();
      const titles: string[] = (data?.query?.allpages || []).map((p: any) => p.title);
      const added = await trySaveCandidates(
        lang,
        titles,
        existingTitles,
        Math.min(12, targetTotalNew - totalAdded)
      );
      totalAdded += added;
    } catch {
      // continue to next letter
    }
  }

  // 2. Also sample random main-namespace pages across the entire wiki
  let randomRounds = 0;
  while (totalAdded < targetTotalNew && randomRounds < 15) {
    randomRounds++;
    const url = `https://${lang}.wikisource.org/w/api.php?action=query&list=random&rnnamespace=0&rnfilterredir=nonredirects&rnlimit=50&format=json&origin=*`;
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "OpenShelfLibrary/1.0 (educational project)" },
      });
      if (!res.ok) continue;
      const data: any = await res.json();
      const titles: string[] = (data?.query?.random || []).map((p: any) => p.title);
      const added = await trySaveCandidates(
        lang,
        titles,
        existingTitles,
        targetTotalNew - totalAdded
      );
      totalAdded += added;
    } catch {
      // continue
    }
  }

  return totalAdded;
}

async function run() {
  console.log("=== ALPHABET-JUMP + RANDOM INDIC IMPORTER ===\n");

  const mlLetters = ["അ", "ആ", "ഇ", "ഉ", "എ", "ക", "ഗ", "ച", "ജ", "ത", "ദ", "ന", "പ", "ബ", "ഭ", "മ", "യ", "ര", "ല", "വ", "ശ", "സ", "ഹ"];
  const hiLetters = ["अ", "आ", "इ", "उ", "ए", "क", "ग", "च", "ज", "त", "द", "न", "प", "ब", "भ", "म", "य", "र", "ल", "व", "श", "स", "ह"];

  const mlExistingSnap = await db.collection("books").where("language", "==", "ml").get();
  const mlExisting = new Set(mlExistingSnap.docs.map((d) => d.data().title));
  console.log(`Starting Malayalam count: ${mlExisting.size}. Importing up to 100 new works...`);
  const mlAdded = await importByAlphabetJumps("ml", mlLetters, 100, mlExisting);

  const hiExistingSnap = await db.collection("books").where("language", "==", "hi").get();
  const hiExisting = new Set(hiExistingSnap.docs.map((d) => d.data().title));
  console.log(`\nStarting Hindi count: ${hiExisting.size}. Importing up to 100 new works...`);
  const hiAdded = await importByAlphabetJumps("hi", hiLetters, 100, hiExisting);

  const totalSnap = await db.collection("books").get();
  console.log(
    `\nFINISHED! Added +${mlAdded} Malayalam and +${hiAdded} Hindi works.\nNew Totals -> Malayalam: ${mlExisting.size} | Hindi: ${hiExisting.size} | Total Library: ${totalSnap.size} books.`
  );
}

run();