import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import serviceAccount from "../serviceAccountKey.json";

initializeApp({
  credential: cert(serviceAccount as any),
});

const db = getFirestore();

const HEADERS = {
  "User-Agent": "OpenShelfBot/1.0 (https://library-jiq5.vercel.app; admin@openshelf.local)",
  Accept: "application/json, text/plain, */*",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function politeFetch(url: string, delayMs = 200): Promise<Response> {
  await sleep(delayMs);
  return fetch(url, { headers: HEADERS, redirect: "follow" });
}

// Safely truncate by UTF-8 byte length so Malayalam/Hindi 3-byte chars never exceed Firestore's 1 MiB limit
function truncateToMaxBytes(str: string, maxBytes = 900000): string {
  const buf = Buffer.from(str, "utf8");
  if (buf.length <= maxBytes) return str;
  return buf.subarray(0, maxBytes).toString("utf8").replace(/\uFFFD$/, "");
}

function getCanonicalKey(title: string, language: string): string {
  const base = title
    .split(/[;:(\[/|]/)[0]
    .replace(/\b(the|a|an|vol|volume|part|edition)\b/gi, "")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase()
    .trim();
  return `${language}:${base}`;
}

const BLOCKED_KEYWORDS = [
  "newspaper", "gazette", "journal", "magazine", "bulletin", "newsletter",
  "encyclopedia", "dictionary", "catalogue", "index of", "proceedings",
  "annual report", "almanac", "periodical", "chronicle", "weekly", "daily",
  "പത്രം", "വാർത്ത", "മാസിക", "ആഴ്ചപ്പതിപ്പ്", "ദിനപത്രം", "ലേഖനം",
  "പ്രസംഗം", "നിഘണ്ടു", "വിജ്ഞാനകോശം", "സൂചിക", "പട്ടിക", "റിപ്പോർട്ട്",
  "മനോരമ", "മാതൃഭൂമി", "ദീപിക", "ദേശാഭിമാനി", "കേസരി", "സ്വദേശാഭിമാനി",
  "ഭാഷാപോഷിണി", "വിദ്യാവിനോദിനി", "രസികരഞ്ജിനി", "മംഗളോദയം",
  "समाचार", "अखबार", "पत्रिका", "साप्ताहिक", "मासिक", "दैनिक", "गजट",
  "भाषण", "शब्दकोश", "विश्वकोश", "सूची", "रिपोर्ट", "सरस्वती", "हंस",
  "इंदु", "माधुरी", "चाँद", "प्रताप", "मतवाला", "कर्मवीर", "विशाल भारत",
];

function isBlockedContent(title: string, extra: string[] = []): boolean {
  const haystack = `${title} ${extra.join(" ")}`.toLowerCase();
  return BLOCKED_KEYWORDS.some((kw) => haystack.includes(kw.toLowerCase()));
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<table[\s\S]*?<\/table>/gi, "")
    .replace(/<sup[\s\S]*?<\/sup>/gi, "")
    .replace(/<div class="(?:mw-editsection|toc|navbox|printfooter|catlinks)"[\s\S]*?<\/div>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, d) =>
      Number(d) === 160 ? " " : Number(d) === 8203 ? "" : String.fromCharCode(Number(d))
    )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getChapterOrder(heading: string): number {
  const clean = heading.replace(/[-–—_./\s]/g, "").toLowerCase();
  const asciiMatch = clean.match(/\d+/);
  if (asciiMatch) return parseInt(asciiMatch[0], 10);

  const romanMap: Record<string, number> = {
    i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10,
    xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16, xvii: 17, xviii: 18, xix: 19, xx: 20,
  };
  const romanToken = heading.trim().split(/[\s:.-]+/).pop()?.toLowerCase() || "";
  if (romanMap[romanToken]) return romanMap[romanToken];

  const words: [string, number][] = [
    ["ആമുഖം", 0], ["മുഖവുര", 0], ["भूमिका", 0], ["प्रस्तावना", 0], ["preface", 0], ["introduction", 0],
    ["ഒന്ന്", 1], ["ഒന്നാം", 1], ["പ്രഥമ", 1], ["पहला", 1], ["प्रथम", 1], ["एक", 1],
    ["രണ്ട്", 2], ["രണ്ടാം", 2], ["ദ്വിതീയ", 2], ["दूसरा", 2], ["द्वितीय", 2], ["दो", 2],
    ["മൂന്ന്", 3], ["മൂന്നാം", 3], ["തൃതീയ", 3], ["तीसरा", 3], ["तृतीय", 3], ["तीन", 3],
    ["നാല്", 4], ["നാലാം", 4], ["ചതുർത്ഥ", 4], ["चौथा", 4], ["चतुर्थ", 4], ["चार", 4],
    ["അഞ്ച്", 5], ["അഞ്ചാം", 5], ["പഞ്ചമ", 5], ["पाँचवाँ", 5], ["पंचम", 5], ["पाँच", 5], ["पांच", 5],
    ["ആറ്", 6], ["ആറാം", 6], ["ഷഷ്ഠ", 6], ["छठा", 6], ["षष्ठ", 6], ["छह", 6],
    ["ഏഴ്", 7], ["ഏഴാം", 7], ["സപ്തമ", 7], ["सातवाँ", 7], ["सप्तम", 7], ["सात", 7],
    ["എട്ട്", 8], ["എട്ടാം", 8], ["അഷ്ടമ", 8], ["आठवाँ", 8], ["अष्टम", 8], ["आठ", 8],
    ["ഒമ്പത്", 9], ["ഒമ്പതാം", 9], ["നവമ", 9], ["नौवाँ", 9], ["नवम", 9], ["नौ", 9],
    ["പത്ത്", 10], ["പത്താം", 10], ["ദശമ", 10], ["दसवाँ", 10], ["दशम", 10], ["दस", 10],
    ["പതിനൊന്ന്", 11], ["പന്ത്രണ്ട്", 12], ["പതിമൂന്ന്", 13], ["പതിനാല്", 14], ["പതിനഞ്ച്", 15],
  ];

  for (const [w, num] of words) {
    if (clean.includes(w)) return num;
  }
  return 999;
}

function guessCategory(title: string, extra: string[] = []): string {
  const s = `${title} ${extra.join(" ")}`.toLowerCase();
  if (s.includes("poem") || s.includes("poetry") || s.includes("കവിത") || s.includes("कविता") || s.includes("काव्य")) return "Poetry";
  if (s.includes("horror") || s.includes("gothic") || s.includes("ghost")) return "Horror";
  if (s.includes("science fiction") || s.includes("sci-fi")) return "Sci-Fi";
  if (s.includes("mystery") || s.includes("detective") || s.includes("crime")) return "Mystery";
  if (s.includes("romance") || s.includes("love")) return "Romance";
  if (s.includes("adventure") || s.includes("voyage")) return "Adventure";
  if (s.includes("philosophy") || s.includes("ethics") || s.includes("തത്ത്വ") || s.includes("दर्शन")) return "Philosophy";
  return "Classic";
}

// 1. Scan Gutenberg IDs 10..900 to add brand-new English classics not already in Firestore
async function importNewEnglishBooks(existingKeys: Set<string>, targetNew = 80) {
  console.log(`\n=== SCANNING GUTENBERG FOR ${targetNew} NEW ENGLISH BOOKS ===`);
  let added = 0;

  for (let id = 10; id <= 900 && added < targetNew; id++) {
    const txtUrl = `https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`;
    try {
      const res = await politeFetch(txtUrl, 150);
      if (!res.ok) continue;

      const raw = await res.text();
      const titleMatch = raw.match(/^Title:\s*(.+)$/im);
      const authorMatch = raw.match(/^Author:\s*(.+)$/im);
      const langMatch = raw.match(/^Language:\s*(.+)$/im);

      if (langMatch && !langMatch[1].toLowerCase().includes("english")) continue;

      const bookTitle = (titleMatch?.[1] || "").split(";")[0].trim();
      const authorName = (authorMatch?.[1] || "Classic Author").trim();
      if (!bookTitle || isBlockedContent(bookTitle)) continue;

      const key = getCanonicalKey(bookTitle, "en");
      if (existingKeys.has(key)) continue;

      const text = raw
        .replace(/^[\s\S]*?\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[\s\S]*?\*\*\*\s*/i, "")
        .replace(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[\s\S]*$/i, "")
        .trim();

      if (text.length < 15000) continue;

      const coverUrl = `https://www.gutenberg.org/cache/epub/${id}/pg${id}.cover.medium.jpg`;

      await db.collection("books").add({
        title: bookTitle,
        author: authorName,
        category: guessCategory(bookTitle),
        language: "en",
        coverUrl,
        content: truncateToMaxBytes(text, 900000),
        createdAt: FieldValue.serverTimestamp(),
      });

      existingKeys.add(key);
      added++;
      console.log(`[EN +${added}/${targetNew}] #${id} ${bookTitle} — ${authorName}`);
    } catch {
      continue;
    }
  }
  console.log(`English import complete: +${added} new books.`);
}

// 2. Fetch Wikisource HTML via action=parse
async function fetchParsedWikisourceText(baseUrl: string, pageTitle: string): Promise<string> {
  const url = `${baseUrl}?action=parse&page=${encodeURIComponent(pageTitle)}&prop=text&format=json`;
  const res = await politeFetch(url, 220);
  if (!res.ok) return "";
  const data = await res.json();
  const html = data.parse?.text?.["*"] || "";
  return stripHtml(html);
}

async function importWikisourceLanguage(
  lang: "ml" | "hi",
  categories: string[],
  existingKeys: Set<string>,
  targetNew = 80
) {
  console.log(`\n=== IMPORTING UP TO ${targetNew} NEW ${lang.toUpperCase()} WORKS ===`);
  const baseUrl = `https://${lang}.wikisource.org/w/api.php`;
  const candidateTitles = new Set<string>();

  for (const cat of categories) {
    const url = `${baseUrl}?action=query&list=categorymembers&cmtitle=${encodeURIComponent(
      cat
    )}&cmnamespace=0&cmlimit=250&format=json`;
    const res = await politeFetch(url, 200);
    if (!res.ok) {
      console.log(` [HTTP ${res.status}] ${cat}`);
      continue;
    }
    const data = await res.json();
    const members = data.query?.categorymembers || [];
    console.log(` Category "${cat}" -> ${members.length} entries`);
    for (const m of members) {
      if (!m.title.includes("/") && !isBlockedContent(m.title, [cat])) {
        candidateTitles.add(m.title);
      }
    }
  }

  console.log(` Unique ${lang.toUpperCase()} candidates queued: ${candidateTitles.size}`);
  let added = 0;

  for (const bookTitle of candidateTitles) {
    if (added >= targetNew) break;
    const key = getCanonicalKey(bookTitle, lang);
    if (existingKeys.has(key)) continue;

    try {
      const infoUrl = `${baseUrl}?action=query&titles=${encodeURIComponent(
        bookTitle
      )}&prop=categories&cllimit=25&format=json`;
      const infoRes = await politeFetch(infoUrl, 180);
      if (!infoRes.ok) continue;
      const infoData = await infoRes.json();
      const pageObj: any = Object.values(infoData.query?.pages || {})[0];
      if (!pageObj || pageObj.missing) continue;

      const pageCats = (pageObj.categories || []).map((c: any) => c.title || "");
      if (isBlockedContent(bookTitle, pageCats)) continue;

      const subUrl = `${baseUrl}?action=query&list=allpages&apprefix=${encodeURIComponent(
        bookTitle + "/"
      )}&apnamespace=0&aplimit=100&format=json`;
      const subRes = await politeFetch(subUrl, 180);
      const subData = subRes.ok ? await subRes.json() : {};
      const subpages: string[] = (subData.query?.allpages || [])
        .map((p: any) => p.title)
        .filter((t: string) => !isBlockedContent(t));

      let assembledContent = "";

      if (subpages.length >= 2) {
        const orderedSubs = subpages
          .map((subTitle) => {
            const chName = subTitle.slice(bookTitle.length + 1);
            return { subTitle, chName, order: getChapterOrder(chName) };
          })
          .sort((a, b) => a.order - b.order);

        const knownOrders = orderedSubs.map((s) => s.order).filter((o) => o < 999);
        if (knownOrders.length > 0 && Math.min(...knownOrders) > 1) {
          console.log(` [SKIP] ${bookTitle} (starts at chapter ${Math.min(...knownOrders)})`);
          continue;
        }

        const chapterTexts: string[] = [];
        for (const ch of orderedSubs.slice(0, 45)) {
          const clean = await fetchParsedWikisourceText(baseUrl, ch.subTitle);
          if (clean.length > 80) {
            chapterTexts.push(`--- ${ch.chName} ---\n\n${clean}`);
          }
        }
        if (chapterTexts.length < 2) {
          console.log(` [SKIP] ${bookTitle} (too few readable chapters)`);
          continue;
        }
        assembledContent = chapterTexts.join("\n\n\n");
      } else {
        assembledContent = await fetchParsedWikisourceText(baseUrl, bookTitle);
      }

      if (assembledContent.length < 800) {
        console.log(` [SKIP] ${bookTitle} (only ${assembledContent.length} chars)`);
        continue;
      }

      let authorName = lang === "ml" ? "ക്ലാസിക് രചയിതാവ്" : "क्लासिक लेखक";
      for (const c of pageCats) {
        const m = c.match(/(?:Author|രചയിതാവ്|लेखक|कृती|കൃതികൾ)\s*:\s*(.+)/i);
        if (m && m[1]) {
          authorName = m[1].trim();
          break;
        }
      }

      await db.collection("books").add({
        title: bookTitle,
        author: authorName,
        category: guessCategory(bookTitle, pageCats),
        language: lang,
        coverUrl: null,
        content: truncateToMaxBytes(assembledContent, 900000),
        createdAt: FieldValue.serverTimestamp(),
      });

      existingKeys.add(key);
      added++;
      console.log(`[${lang.toUpperCase()} +${added}/${targetNew}] ${bookTitle} (${assembledContent.length} chars)`);
    } catch (err: any) {
      console.log(` [ERR] ${bookTitle}: ${err.message}`);
    }
  }

  console.log(`${lang.toUpperCase()} import complete: +${added} new books.`);
}

async function main() {
  console.log("=== LOADING EXISTING CATALOG ===");
  const snap = await db.collection("books").get();
  const existingKeys = new Set<string>();
  for (const d of snap.docs) {
    const data = d.data();
    existingKeys.add(getCanonicalKey(data.title || "", data.language || "en"));
  }
  console.log(`Currently in Firestore: ${existingKeys.size} unique books.\n`);

  await importNewEnglishBooks(existingKeys, 80);

  await importWikisourceLanguage(
    "ml",
    [
      "വർഗ്ഗം:നോവലുകൾ",
      "വർഗ്ഗം:കവിതകൾ",
      "വർഗ്ഗം:കഥകൾ",
      "വർഗ്ഗം:ചെറുകഥകൾ",
      "വർഗ്ഗം:നാടകങ്ങൾ",
      "വർഗ്ഗം:മലയാളം നോവലുകൾ",
      "വർഗ്ഗം:മലയാളം കവിതകൾ",
      "വർഗ്ഗം:കുമാരനാശാന്റെ കൃതികൾ",
      "വർഗ്ഗം:വള്ളത്തോൾ നാരായണമേനോന്റെ കൃതികൾ",
      "വർഗ്ഗം:ചങ്ങമ്പുഴ കൃഷ്ണപിള്ളയുടെ കൃതികൾ",
      "വർഗ്ഗം:ഉള്ളൂർ എസ്. പരമേശ്വരയ്യരുടെ കൃതികൾ",
      "വർഗ്ഗം:തുഞ്ചത്ത് രാമാനുജൻ എഴുത്തച്ഛന്റെ കൃതികൾ",
      "വർഗ്ഗം:സി.വി. രാമൻപിള്ളയുടെ കൃതികൾ",
      "വർഗ്ഗം:ഒ. ചന്തുമേനോന്റെ കൃതികൾ",
    ],
    existingKeys,
    80
  );

  await importWikisourceLanguage(
    "hi",
    [
      "श्रेणी:उपन्यास",
      "श्रेणी:कहानी",
      "श्रेणी:कहानियाँ",
      "श्रेणी:कविता",
      "श्रेणी:कविताएँ",
      "श्रेणी:नाटक",
      "श्रेणी:प्रेमचंद",
      "श्रेणी:जयशंकर प्रसाद",
      "श्रेणी:रवीन्द्रनाथ ठाकुर",
      "श्रेणी:महादेवी वर्मा",
      "श्रेणी:सूर्यकांत त्रिपाठी निराला",
      "श्रेणी:सुमित्रानंदन पंत",
      "श्रेणी:शरत्चंद्र चट्टोपाध्याय",
      "श्रेणी:कबीर",
      "श्रेणी:तुलसीदास",
    ],
    existingKeys,
    80
  );

  console.log("\n=== ALL IMPORTS COMPLETE ===");
}

main();