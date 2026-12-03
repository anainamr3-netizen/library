import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import serviceAccount from "../serviceAccountKey.json";

initializeApp({
  credential: cert(serviceAccount as any),
});

const db = getFirestore();

const HEADERS = {
  "User-Agent": "OpenShelfBot/1.0 (https://library-jiq5.vercel.app; admin@openshelf.local)",
  Accept: "application/json, */*",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function politeFetch(url: string, delayMs = 200): Promise<Response> {
  await sleep(delayMs);
  return fetch(url, { headers: HEADERS, redirect: "follow" });
}

function truncateToMaxBytes(str: string, maxBytes = 900000): string {
  const buf = Buffer.from(str, "utf8");
  if (buf.length <= maxBytes) return str;
  return buf.subarray(0, maxBytes).toString("utf8").replace(/\uFFFD$/, "");
}

function getCanonicalKey(title: string): string {
  const base = title
    .split(/[;:(\[/|]/)[0]
    .replace(/\b(the|a|an|vol|volume|part|edition)\b/gi, "")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase()
    .trim();
  return `en:${base}`;
}

const BLOCKED_KEYWORDS = [
  "newspaper", "gazette", "journal", "magazine", "bulletin", "newsletter",
  "encyclopedia", "dictionary", "catalogue", "index of", "proceedings",
  "annual report", "almanac", "periodical", "chronicle", "weekly", "daily",
  "speech", "address to", "letter to", "act of", "treaty", "constitution",
];

function isBlockedContent(title: string, extra: string[] = []): boolean {
  const haystack = `${title} ${extra.join(" ")}`.toLowerCase();
  return BLOCKED_KEYWORDS.some((kw) => haystack.includes(kw));
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<table[\s\S]*?<\/table>/gi, "")
    .replace(/<sup[\s\S]*?<\/sup>/gi, "")
    .replace(/<div class="(?:mw-editsection|toc|navbox|printfooter|catlinks|ws-noexport)"[\s\S]*?<\/div>/gi, "")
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
    xxi: 21, xxii: 22, xxiii: 23, xxiv: 24, xxv: 25,
  };
  const romanToken = heading.trim().split(/[\s:.-]+/).pop()?.toLowerCase() || "";
  if (romanMap[romanToken]) return romanMap[romanToken];

  if (clean.includes("preface") || clean.includes("introduction") || clean.includes("prologue")) return 0;
  return 999;
}

function guessCategory(title: string, extra: string[] = []): string {
  const s = `${title} ${extra.join(" ")}`.toLowerCase();
  if (s.includes("poem") || s.includes("poetry") || s.includes("verse") || s.includes("sonnet")) return "Poetry";
  if (s.includes("horror") || s.includes("gothic") || s.includes("ghost") || s.includes("weird")) return "Horror";
  if (s.includes("science fiction") || s.includes("fantasy")) return "Sci-Fi";
  if (s.includes("mystery") || s.includes("detective") || s.includes("crime")) return "Mystery";
  if (s.includes("romance") || s.includes("love")) return "Romance";
  if (s.includes("adventure") || s.includes("voyage")) return "Adventure";
  if (s.includes("philosophy") || s.includes("ethics") || s.includes("essays")) return "Philosophy";
  return "Classic";
}

async function fetchParsedText(baseUrl: string, pageTitle: string): Promise<string> {
  const url = `${baseUrl}?action=parse&page=${encodeURIComponent(pageTitle)}&prop=text&format=json`;
  const res = await politeFetch(url, 180);
  if (!res.ok) return "";
  const data = await res.json();
  return stripHtml(data.parse?.text?.["*"] || "");
}

async function main() {
  console.log("=== LOADING EXISTING ENGLISH TITLES ===");
  const snap = await db.collection("books").where("language", "==", "en").get();
  const existingKeys = new Set<string>();
  for (const d of snap.docs) {
    existingKeys.add(getCanonicalKey(d.data().title || ""));
  }
  console.log(`Already in Firestore: ${existingKeys.size} English books.\n`);

  const baseUrl = "https://en.wikisource.org/w/api.php";
  const categories = [
    "Category:Novels",
    "Category:Short_stories",
    "Category:Horror_fiction",
    "Category:Science_fiction",
    "Category:Detective_fiction",
    "Category:Adventure_fiction",
    "Category:Gothic_fiction",
    "Category:Fantasy_novels",
    "Category:Works_by_Edgar_Allan_Poe",
    "Category:Works_by_H._P._Lovecraft",
    "Category:Works_by_Arthur_Conan_Doyle",
    "Category:Works_by_O._Henry",
    "Category:Works_by_Anton_Chekhov",
    "Category:Works_by_Guy_de_Maupassant",
    "Category:Works_by_H._G._Wells",
    "Category:Works_by_Mark_Twain",
    "Category:Works_by_Oscar_Wilde",
    "Category:Works_by_Rudyard_Kipling",
    "Category:Works_by_Rabindranath_Tagore",
  ];

  const candidateTitles = new Set<string>();

  for (const cat of categories) {
    const url = `${baseUrl}?action=query&list=categorymembers&cmtitle=${encodeURIComponent(
      cat
    )}&cmnamespace=0&cmlimit=200&format=json`;
    const res = await politeFetch(url, 180);
    if (!res.ok) {
      console.log(` [HTTP ${res.status}] ${cat}`);
      continue;
    }
    const data = await res.json();
    const members = data.query?.categorymembers || [];
    console.log(` ${cat} -> ${members.length} entries`);
    for (const m of members) {
      if (!m.title.includes("/") && !isBlockedContent(m.title, [cat])) {
        candidateTitles.add(m.title);
      }
    }
  }

  console.log(`\nQueued ${candidateTitles.size} unique English candidates. Importing up to 100...\n`);

  let added = 0;
  const targetNew = 100;

  for (const bookTitle of candidateTitles) {
    if (added >= targetNew) break;
    const key = getCanonicalKey(bookTitle);
    if (existingKeys.has(key)) continue;

    try {
      const infoUrl = `${baseUrl}?action=query&titles=${encodeURIComponent(
        bookTitle
      )}&prop=categories&cllimit=25&format=json`;
      const infoRes = await politeFetch(infoUrl, 160);
      if (!infoRes.ok) continue;
      const infoData = await infoRes.json();
      const pageObj: any = Object.values(infoData.query?.pages || {})[0];
      if (!pageObj || pageObj.missing) continue;

      const pageCats = (pageObj.categories || []).map((c: any) => c.title || "");
      if (isBlockedContent(bookTitle, pageCats)) continue;

      const subUrl = `${baseUrl}?action=query&list=allpages&apprefix=${encodeURIComponent(
        bookTitle + "/"
      )}&apnamespace=0&aplimit=80&format=json`;
      const subRes = await politeFetch(subUrl, 160);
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
        if (knownOrders.length > 0 && Math.min(...knownOrders) > 1) continue;

        const chapterTexts: string[] = [];
        for (const ch of orderedSubs.slice(0, 40)) {
          const clean = await fetchParsedText(baseUrl, ch.subTitle);
          if (clean.length > 150) {
            chapterTexts.push(`--- ${ch.chName} ---\n\n${clean}`);
          }
        }
        if (chapterTexts.length < 2) continue;
        assembledContent = chapterTexts.join("\n\n\n");
      } else {
        assembledContent = await fetchParsedText(baseUrl, bookTitle);
      }

      if (assembledContent.length < 3000) continue;

      let authorName = "Classic Author";
      for (const c of pageCats) {
        const m = c.match(/Category:(?:Works by|Novels by|Short stories by|Poems by)\s+(.+)/i);
        if (m && m[1]) {
          authorName = m[1].trim();
          break;
        }
      }

      await db.collection("books").add({
        title: bookTitle,
        author: authorName,
        category: guessCategory(bookTitle, pageCats),
        language: "en",
        coverUrl: null,
        content: truncateToMaxBytes(assembledContent, 900000),
        createdAt: FieldValue.serverTimestamp(),
      });

      existingKeys.add(key);
      added++;
      console.log(`[EN +${added}/${targetNew}] ${bookTitle} — ${authorName} (${assembledContent.length} chars)`);
    } catch (err: any) {
      console.log(` [ERR] ${bookTitle}: ${err.message}`);
    }
  }

  console.log(`\n=== DONE! Added ${added} brand-new English works ===`);
}

main();
