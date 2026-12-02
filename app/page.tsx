"use client";
import { useEffect, useMemo, useState } from "react";
import { db, auth, googleProvider } from "./firebase";
import {
  collection,
  addDoc,
  setDoc,
  doc,
  deleteDoc,
  getDocs,
  query,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { signInWithPopup, signOut, onAuthStateChanged, User } from "firebase/auth";

const MAIN_TABS = [
  { code: "all", label: "All Books" },
  { code: "user_works", label: "✍️ User Works" },
  { code: "en", label: "English" },
  { code: "ml", label: "മലയാളം" },
  { code: "hi", label: "हिन्दी" },
  { code: "bookmarks", label: "🔖 Bookmarks" },
];

interface Review {
  id: string;
  bookId: string;
  reviewer: string;
  rating: number;
  comment: string;
  createdAt?: any;
}
function OpenShelfLogo({ darkMode }: { darkMode: boolean }) {
  return (
    <div className="inline-flex items-center gap-3 mb-2">
      <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 via-orange-500 to-indigo-600 p-[2px] shadow-md">
        <div
          className={`w-full h-full rounded-[14px] flex items-center justify-center ${
            darkMode ? "bg-[#131620]" : "bg-[#FAF7F2]"
          }`}
        >
          <svg
            viewBox="0 0 32 32"
            fill="none"
            className="w-6 h-6"
            aria-hidden="true"
          >
            {/* Open Book Pages */}
            <path
              d="M4 8.5C4 7.67 4.67 7 5.5 7H13C14.66 7 16 8.34 16 10V24.5C16 23.4 15.1 22.5 14 22.5H5.5C4.67 22.5 4 21.83 4 21V8.5Z"
              fill={darkMode ? "#FBBF24" : "#D97706"}
              fillOpacity="0.9"
            />
            <path
              d="M28 8.5C28 7.67 27.33 7 26.5 7H19C17.34 7 16 8.34 16 10V24.5C16 23.4 16.9 22.5 18 22.5H26.5C27.33 22.5 28 21.83 28 21V8.5Z"
              fill={darkMode ? "#818CF8" : "#4F46E5"}
              fillOpacity="0.9"
            />
            {/* Center Bookmark Ribbon */}
            <path
              d="M15 6H17V15L16 13.8L15 15V6Z"
              fill="#F43F5E"
            />
          </svg>
        </div>
      </div>
      <span
        className={`text-xs font-semibold uppercase tracking-[0.2em] px-2.5 py-1 rounded-full border ${
          darkMode
            ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
            : "bg-amber-500/10 border-amber-600/20 text-amber-800"
        }`}
      >
        EN • മലയാളം • हिन्दी
      </span>
    </div>
  );
}

function AuthorAvatar({
  authorName,
  photoUrl,
  size = "md",
}: {
  authorName: string;
  photoUrl?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const [resolvedPhoto, setResolvedPhoto] = useState<string | null>(photoUrl || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (photoUrl) {
      setResolvedPhoto(photoUrl);
      setFailed(false);
      return;
    }

    let cancelled = false;
    // Strip parentheses e.g. "കുമാരനാശാൻ (Kumaran Asan)" -> "Kumaran Asan" for Wikipedia lookup
    const parenMatch = authorName.match(/\(([^)]+)\)/);
    const lookupName = (parenMatch ? parenMatch[1] : authorName).trim();

    if (!lookupName || lookupName === "Classic Author") return;

    fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        lookupName.replace(/\s+/g, "_")
      )}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.thumbnail?.source) {
          setResolvedPhoto(data.thumbnail.source);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [authorName, photoUrl]);

  const dims =
    size === "sm"
      ? "w-6 h-6 text-[10px]"
      : size === "lg"
      ? "w-20 h-20 text-2xl"
      : "w-10 h-10 text-sm";

  const initials = (authorName || "A")
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  if (resolvedPhoto && !failed) {
    return (
      <img
        src={resolvedPhoto}
        alt={authorName}
        onError={() => setFailed(true)}
        className={`${dims} rounded-full object-cover border border-white/20 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  );
}

function BookCoverCard({
  book,
  isUserWork,
  isBookmarked,
  bookLang,
  onToggleBookmark,
}: {
  book: any;
  isUserWork: boolean;
  isBookmarked: boolean;
  bookLang: string;
  onToggleBookmark: (bookId: string, e: React.MouseEvent) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const cleanQueryTitle = (book.title || "").split(":")[0].trim();
  const openLibraryUrl = `https://covers.openlibrary.org/b/title/${encodeURIComponent(
    cleanQueryTitle
  )}-L.jpg?default=false`;
  const coverSrc = book.coverUrl || openLibraryUrl;

  const fallbackTheme = isUserWork
    ? "bg-gradient-to-br from-violet-900 via-indigo-900 to-slate-900"
    : bookLang === "ML"
    ? "bg-gradient-to-br from-teal-900 via-emerald-900 to-slate-900"
    : bookLang === "HI"
    ? "bg-gradient-to-br from-amber-900 via-orange-900 to-stone-900"
    : "bg-gradient-to-br from-slate-800 via-emerald-950 to-zinc-900";

  return (
    <div
      className={`relative w-full h-56 rounded-xl mb-3.5 overflow-hidden flex flex-col justify-between shadow-sm ${fallbackTheme} text-white`}
    >
      {/* Subtle Book Spine Crease on Left */}
      <div className="absolute inset-y-0 left-0 w-2.5 bg-gradient-to-r from-black/40 via-white/10 to-transparent z-20 pointer-events-none" />

      {!imgFailed && coverSrc && (
        <img
          src={coverSrc}
          alt={book.title}
          loading="lazy"
          onError={() => setImgFailed(true)}
          onLoad={(e) => {
            if (e.currentTarget.naturalWidth <= 1) setImgFailed(true);
          }}
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}

      {/* Top Tag & Bookmark Bar */}
      <div className="relative z-10 flex items-center justify-between pl-4 pr-2.5 py-2 bg-black/50 text-[10px] uppercase tracking-widest">
        <span className="truncate font-semibold text-amber-200/95">
          {isUserWork ? "Indie Work" : book.category || "Classic"}
        </span>
        <div className="flex items-center gap-1.5 ml-1">
          <span className="px-1.5 py-0.5 rounded bg-white/15 font-semibold">
            {bookLang}
          </span>
          <button
            type="button"
            title={isBookmarked ? "Remove bookmark" : "Bookmark book"}
            onClick={(e) => onToggleBookmark(book.id, e)}
            className={`px-1.5 py-0.5 rounded text-xs cursor-pointer ${
              isBookmarked
                ? "bg-amber-400 text-gray-950 font-bold"
                : "bg-white/15 text-white hover:bg-white/30"
            }`}
          >
            {isBookmarked ? "★" : "☆"}
          </button>
        </div>
      </div>

      {/* Ornamental Typographic Cover when no external image exists */}
      {imgFailed && (
        <div className="relative z-10 pl-5 pr-4 py-4 flex-1 flex flex-col justify-between border-t border-white/10">
          <div>
            <div className="w-6 h-0.5 bg-amber-400/70 mb-2.5 rounded-full" />
            <h3 className="font-serif text-lg font-bold leading-snug line-clamp-3 tracking-tight">
              {book.title}
            </h3>
          </div>
          <p className="text-xs text-amber-100/80 italic line-clamp-1 border-t border-white/10 pt-2">
            {book.author}
          </p>
        </div>
      )}
    </div>
  );
}
const FAMOUS_KEYWORDS = [
  "pride and prejudice", "frankenstein", "dracula", "sherlock holmes",
  "moby-dick", "moby dick", "dorian gray", "alice's adventures in wonderland",
  "time machine", "war of the worlds", "jane eyre", "wuthering heights",
  "great expectations", "tale of two cities", "crime and punishment",
  "brothers karamazov", "war and peace", "anna karenina", "odyssey",
  "iliad", "count of monte cristo", "three musketeers", "little women",
  "treasure island", "jekyll and hyde", "heart of darkness",
  "call of the wild", "huckleberry finn", "tom sawyer",
  "romeo and juliet", "hamlet", "macbeth", "metamorphosis",
  "art of war", "meditations", "republic", "divine comedy",
  "don quixote", "les misérables", "les miserables", "scarlet letter",
  // Malayalam
  "വീണപൂവ്", "നളിനി", "ലീല", "കരുണ", "ചണ്ഡാലഭിക്ഷുകി", "ദുരവസ്ഥ",
  "രമണൻ", "ഇന്ദുലേഖ", "മാർത്താണ്ഡവർമ്മ", "ഐതിഹ്യമാല", "അദ്ധ്യാത്മരാമായണം",
  "മഹാഭാരതം", "കുമാരനാശാൻ", "വള്ളത്തോൾ", "ചങ്ങമ്പുഴ", "എഴുത്തച്ഛൻ",
  // Hindi
  "गोदान", "गबन", "निर्मला", "सेवासदन", "कफ़न", "पूस की रात", "ईदगाह",
  "कामायनी", "मधुशाला", "रश्मिरथी", "चन्द्रकान्ता", "गीतांजलि",
  "प्रेमचंद", "जयशंकर प्रसाद", "रवीन्द्रनाथ", "महादेवी वर्मा", "कबीर", "तुलसीदास",
];

function getPopularityScore(book: any, ratingStat?: { sum: number; count: number; avg: string }): number {
  const titleLower = (book.title || "").toLowerCase();
  const authorLower = (book.author || "").toLowerCase();
  let score = 0;

  const matchIndex = FAMOUS_KEYWORDS.findIndex(
    (kw) => titleLower.includes(kw) || authorLower.includes(kw)
  );
  if (matchIndex !== -1) {
    score += 1000 - matchIndex * 5;
  }

  if (ratingStat && ratingStat.count > 0) {
    score += Number(ratingStat.avg) * 25 + ratingStat.count * 10;
  }

  const len = (book.content || "").length;
  if (len > 100000) score += 30;
  else if (len > 30000) score += 15;

  return score;
}
export default function Home() {
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("all");
  const [activeCategory, setActiveCategory] = useState("All");
  const [sortBy, setSortBy] = useState<"featured" | "rating" | "newest">("featured");
  const [books, setBooks] = useState<any[]>([]);
  const [allReviews, setAllReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPublishForm, setShowPublishForm] = useState(false);
  const [readingBook, setReadingBook] = useState<any | null>(null);
  const [fontSize, setFontSize] = useState(18);
  const [user, setUser] = useState<User | null>(null);
  const [selectedAuthor, setSelectedAuthor] = useState<{
    name: string;
    authorId?: string | null;
    photoUrl?: string | null;
  } | null>(null);

  const [page, setPage] = useState(0);
  const [darkMode, setDarkMode] = useState(false);

  // Bookmarks & saved page progress
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [savedPages, setSavedPages] = useState<Record<string, number>>({});

  // Publish form state (User Works / Indie Writer only)
  const [publishing, setPublishing] = useState(false);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [language, setLanguage] = useState("en");
  const [coverUrl, setCoverUrl] = useState("");
  const [content, setContent] = useState("");

  // Review form state
  const [reviewerName, setReviewerName] = useState("");
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  // Load bookmarks, reading progress, and theme preference
  useEffect(() => {
    try {
      const rawBookmarks = localStorage.getItem("openshelf_bookmarks");
      if (rawBookmarks) setBookmarkedIds(JSON.parse(rawBookmarks));

      const rawPages = localStorage.getItem("openshelf_pages");
      if (rawPages) setSavedPages(JSON.parse(rawPages));

      const savedTheme = localStorage.getItem("openshelf_dark");
      if (savedTheme === "true") setDarkMode(true);
    } catch (e) {
      console.error("Failed to load preferences:", e);
    }
  }, []);

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("openshelf_dark", String(next));
      } catch {}
      return next;
    });
  };

  const toggleBookmark = (bookId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setBookmarkedIds((prev) => {
      const exists = prev.includes(bookId);
      const updated = exists ? prev.filter((id) => id !== bookId) : [...prev, bookId];
      try {
        localStorage.setItem("openshelf_bookmarks", JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const updateSavedPage = (bookId: string, newPage: number) => {
    setPage(newPage);
    setSavedPages((prev) => {
      const updated = { ...prev, [bookId]: newPage };
      try {
        localStorage.setItem("openshelf_pages", JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const fetchBooksAndReviews = async () => {
    setLoading(true);
    try {
      const booksQuery = query(collection(db, "books"), orderBy("createdAt", "desc"));
      const booksSnap = await getDocs(booksQuery);
      const bookList = booksSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      setBooks(bookList);

      const reviewsQuery = query(collection(db, "reviews"), orderBy("createdAt", "desc"));
      const reviewsSnap = await getDocs(reviewsQuery);
      const reviewList = reviewsSnap.docs.map((doc) => ({
        id: doc.id,
        ...(doc.data() as Omit<Review, "id">),
      }));
      setAllReviews(reviewList);
    } catch (e) {
      console.error("Error loading data:", e);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchBooksAndReviews();
  }, []);
  // Track Google Sign-In state & sync author profile doc in Firestore
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        setAuthor((prev) => prev || firebaseUser.displayName || "");
        setReviewerName((prev) => prev || firebaseUser.displayName || "");
        try {
          await setDoc(
            doc(db, "authors", firebaseUser.uid),
            {
              name: firebaseUser.displayName || "Indie Author",
              photoUrl: firebaseUser.photoURL || null,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch (err) {
          console.error("Author profile sync failed:", err);
        }
      }
    });
    return () => unsub();
  }, []);

  const handleGoogleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      alert("Sign-in failed: " + err.message);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setShowPublishForm(false);
  };

  const handleOpenAuthor = (
    name: string,
    authorId?: string | null,
    photoUrl?: string | null,
    e?: React.MouseEvent
  ) => {
    if (e) e.stopPropagation();
    setReadingBook(null);
    setSelectedAuthor({ name, authorId, photoUrl });
    window.history.pushState({ author: name }, "", `?author=${encodeURIComponent(name)}`);
    window.scrollTo({ top: 0 });
  };


  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const bookId = params.get("book");
      if (!bookId) {
        setReadingBook(null);
        setPage(0);
      } else {
        const found = books.find((b) => b.id === bookId);
        if (found) {
          setReadingBook(found);
          setPage(savedPages[found.id] || 0);
        }
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [books, savedPages]);

  useEffect(() => {
    if (books.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const bookId = params.get("book");
    if (bookId && !readingBook) {
      const found = books.find((b) => b.id === bookId);
      if (found) {
        setReadingBook(found);
        setPage(savedPages[found.id] || 0);
      }
    }
  }, [books]);

  const handleOpenBook = (book: any) => {
    setReadingBook(book);
    setPage(savedPages[book.id] || 0);
    window.history.pushState({ bookId: book.id }, "", `?book=${book.id}`);
    window.scrollTo({ top: 0 });
  };

   const handleCloseBook = () => {
    setReadingBook(null);
    setSelectedAuthor(null);
    setPage(0);
    window.history.pushState({}, "", "/");
    window.scrollTo({ top: 0 });
  };


 const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      alert("Please sign in with Google first to publish your work.");
      return;
    }
    if (!title.trim() || !author.trim() || !content.trim()) return;
    setPublishing(true);

    try {
      await addDoc(collection(db, "books"), {
        title: title.trim(),
        author: author.trim(),
        authorId: user.uid,
        authorPhoto: user.photoURL || null,
        category: "Indie Writer",
        language,
        coverUrl: coverUrl.trim() || null,
        content: content.slice(0, 900000),
        createdAt: serverTimestamp(),
      });
      setTitle("");
      setCoverUrl("");
      setContent("");
      setShowPublishForm(false);
      setActiveTab("user_works");
      fetchBooksAndReviews();
    } catch (err: any) {
      alert("Error saving work: " + err.message);
    }
    setPublishing(false);
  };

  const handleDeleteBook = async (bookId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Delete this work permanently?")) return;
    try {
      await deleteDoc(doc(db, "books", bookId));
      if (readingBook?.id === bookId) handleCloseBook();
      fetchBooksAndReviews();
    } catch (err: any) {
      alert("Could not delete: " + err.message);
    }
  };


  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readingBook || !reviewComment.trim()) return;
    setSubmittingReview(true);

    try {
      const newReviewData = {
        bookId: readingBook.id,
        reviewer: reviewerName.trim() || "Anonymous Reader",
        rating,
        comment: reviewComment.trim(),
        createdAt: serverTimestamp(),
      };
      const docRef = await addDoc(collection(db, "reviews"), newReviewData);

      setAllReviews((prev) => [
        { id: docRef.id, ...newReviewData, createdAt: new Date() },
        ...prev,
      ]);
      setReviewerName("");
      setRating(5);
      setReviewComment("");
    } catch (err: any) {
      alert("Error submitting review: " + err.message);
    }
    setSubmittingReview(false);
  };

  const ratingStatsByBook = useMemo(() => {
    const stats: Record<string, { sum: number; count: number; avg: string }> = {};
    for (const r of allReviews) {
      if (!stats[r.bookId]) stats[r.bookId] = { sum: 0, count: 0, avg: "0.0" };
      stats[r.bookId].sum += Number(r.rating) || 0;
      stats[r.bookId].count += 1;
    }
    for (const id of Object.keys(stats)) {
      stats[id].avg = (stats[id].sum / stats[id].count).toFixed(1);
    }
    return stats;
  }, [allReviews]);

  const tabCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: books.length,
      user_works: books.filter((b) => b.category === "Indie Writer").length,
      en: 0,
      ml: 0,
      hi: 0,
      bookmarks: books.filter((b) => bookmarkedIds.includes(b.id)).length,
    };
    for (const book of books) {
      const code = book.language || "en";
      counts[code] = (counts[code] || 0) + 1;
    }
    return counts;
  }, [books, bookmarkedIds]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>(["All"]);
    for (const book of books) {
      const code = book.language || "en";
      const matchesTab =
        activeTab === "all"
          ? true
          : activeTab === "user_works"
          ? book.category === "Indie Writer"
          : activeTab === "bookmarks"
          ? bookmarkedIds.includes(book.id)
          : code === activeTab;
      if (matchesTab) {
        set.add(book.category || "Indie Writer");
      }
    }
    return Array.from(set);
  }, [books, activeTab, bookmarkedIds]);

const filteredBooks = useMemo(() => {
    const matched = books.filter((book) => {
      const bookLang = book.language || "en";
      const matchesTab =
        activeTab === "all"
          ? true
          : activeTab === "user_works"
          ? book.category === "Indie Writer"
          : activeTab === "bookmarks"
          ? bookmarkedIds.includes(book.id)
          : bookLang === activeTab;
      const matchesCategory =
        activeCategory === "All" || (book.category || "Indie Writer") === activeCategory;
      const matchesSearch =
        book.title?.toLowerCase().includes(search.toLowerCase()) ||
        book.author?.toLowerCase().includes(search.toLowerCase());
      return matchesTab && matchesCategory && matchesSearch;
    });

    if (sortBy === "newest") return matched;

    return [...matched].sort((a, b) => {
      const statA = ratingStatsByBook[a.id];
      const statB = ratingStatsByBook[b.id];
      if (sortBy === "rating") {
        const avgDiff = Number(statB?.avg || 0) - Number(statA?.avg || 0);
        if (avgDiff !== 0) return avgDiff;
        return (statB?.count || 0) - (statA?.count || 0);
      }
      return getPopularityScore(b, statB) - getPopularityScore(a, statA);
    });
  }, [books, activeTab, activeCategory, search, bookmarkedIds, sortBy, ratingStatsByBook]);
  // --- READER VIEW + REVIEWS ---
  if (readingBook) {
    const isBookmarked = bookmarkedIds.includes(readingBook.id);
    const bookReviews = allReviews.filter((r) => r.bookId === readingBook.id);
    const bookStat = ratingStatsByBook[readingBook.id];

    const cleanText = (readingBook.content || "")
      .replace(/^[\s\S]*?\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[\s\S]*?\*\*\*\s*/i, "")
      .replace(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[\s\S]*$/i, "")
      .replace(/&#(\d+);/g, (_: string, d: string) =>
        Number(d) === 160 ? " " : Number(d) === 8203 ? "" : String.fromCharCode(Number(d))
      )
      .trim();

    const CHARS_PER_PAGE = 2500;
    const totalPages = Math.max(1, Math.ceil(cleanText.length / CHARS_PER_PAGE));
    const safePage = Math.min(page, totalPages - 1);
    const pageText = cleanText.slice(
      safePage * CHARS_PER_PAGE,
      (safePage + 1) * CHARS_PER_PAGE
    );

    return (
      <div
        className={`min-h-screen ${
          darkMode ? "bg-zinc-950 text-zinc-100" : "bg-amber-50 text-gray-900"
        }`}
      >
        <main className="p-6 md:p-12 max-w-3xl mx-auto">
          {/* Top Bar */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 mb-6 py-3 border-b ${
              darkMode ? "border-zinc-800" : "border-amber-200"
            }`}
          >
            <button
              onClick={handleCloseBook}
              className={`text-sm font-medium hover:underline cursor-pointer ${
                darkMode ? "text-indigo-400" : "text-indigo-600"
              }`}
            >
              ← Back to Library
            </button>
            <div className="flex items-center gap-2">
              <button
                onClick={toggleDarkMode}
                className={`px-2.5 py-1 rounded text-xs border cursor-pointer ${
                  darkMode
                    ? "bg-zinc-900 border-zinc-700 text-zinc-200"
                    : "bg-white border-gray-300 text-gray-700"
                }`}
              >
                {darkMode ? "☀️ Light" : "🌙 Dark"}
              </button>
              <button
                onClick={() => toggleBookmark(readingBook.id)}
                className={`px-3 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                  isBookmarked
                    ? "bg-amber-500 text-white border-amber-600"
                    : darkMode
                    ? "bg-zinc-900 text-zinc-200 border-zinc-700 hover:bg-zinc-800"
                    : "bg-white text-gray-700 border-gray-300 hover:bg-amber-100"
                }`}
              >
                {isBookmarked ? "★ Bookmarked" : "☆ Bookmark"}
              </button>
              <span className={`text-xs mx-1 ${darkMode ? "text-zinc-400" : "text-gray-500"}`}>
                Page {safePage + 1} of {totalPages}
              </span>
              <button
                onClick={() => setFontSize((s) => Math.max(14, s - 2))}
                className={`px-2.5 py-1 border rounded text-xs cursor-pointer ${
                  darkMode ? "bg-zinc-900 border-zinc-700" : "bg-white border-gray-300"
                }`}
              >
                A-
              </button>
              <button
                onClick={() => setFontSize((s) => Math.min(28, s + 2))}
                className={`px-2.5 py-1 border rounded text-xs cursor-pointer ${
                  darkMode ? "bg-zinc-900 border-zinc-700" : "bg-white border-gray-300"
                }`}
              >
                A+
              </button>
            </div>
          </div>

          {safePage === 0 && (
            <div className="mb-8">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-xs uppercase tracking-wider font-semibold ${
                    darkMode ? "text-indigo-400" : "text-indigo-600"
                  }`}
                >
                  {readingBook.category === "Indie Writer"
                    ? "User Work"
                    : readingBook.category || "Classic"}
                </span>
                <span
                  className={`text-[11px] uppercase px-2 py-0.5 rounded font-medium ${
                    darkMode
                      ? "bg-zinc-800 text-zinc-300"
                      : "bg-amber-200/70 text-amber-900"
                  }`}
                >
                  {readingBook.language || "en"}
                </span>
                {bookStat && (
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded ${
                      darkMode
                        ? "bg-amber-950/60 text-amber-400"
                        : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    ★ {bookStat.avg} ({bookStat.count}{" "}
                    {bookStat.count === 1 ? "review" : "reviews"})
                  </span>
                )}
              </div>
              <h1 className="text-3xl font-serif font-bold mt-1 mb-1">
                {readingBook.title}
              </h1>
              <button
                type="button"
                onClick={() =>
                  handleOpenAuthor(
                    readingBook.author,
                    readingBook.authorId,
                    readingBook.authorPhoto
                  )
                }
                className={`mt-1 inline-flex items-center gap-2 text-sm hover:underline cursor-pointer ${
                  darkMode ? "text-indigo-400" : "text-indigo-600"
                }`}
              >
                <AuthorAvatar
                  authorName={readingBook.author}
                  photoUrl={readingBook.authorPhoto}
                  size="sm"
                />
                <span>By {readingBook.author} →</span>
              </button>

            </div>
          )}

          {/* Fast single-page text slice */}
          <div
            style={{ fontSize: `${fontSize}px` }}
            className={`whitespace-pre-wrap font-serif leading-relaxed min-h-[60vh] ${
              darkMode ? "text-zinc-200" : "text-gray-900"
            }`}
          >
            {pageText}
          </div>

          {/* Page Turn Controls */}
          <div
            className={`flex items-center justify-between mt-10 pt-6 border-t ${
              darkMode ? "border-zinc-800" : "border-amber-200"
            }`}
          >
            <button
              disabled={safePage === 0}
              onClick={() => {
                updateSavedPage(readingBook.id, Math.max(0, safePage - 1));
                window.scrollTo({ top: 0 });
              }}
              className={`px-4 py-2 rounded-lg border text-sm font-medium disabled:opacity-40 cursor-pointer ${
                darkMode
                  ? "bg-zinc-900 border-zinc-700 text-zinc-200"
                  : "bg-white border-gray-300 text-gray-900"
              }`}
            >
              ← Previous Page
            </button>
            <span className={`text-xs ${darkMode ? "text-zinc-400" : "text-gray-500"}`}>
              Page {safePage + 1} / {totalPages}
            </span>
            <button
              disabled={safePage >= totalPages - 1}
              onClick={() => {
                updateSavedPage(readingBook.id, Math.min(totalPages - 1, safePage + 1));
                window.scrollTo({ top: 0 });
              }}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium disabled:opacity-40 cursor-pointer"
            >
              Next Page →
            </button>
          </div>

          {/* Reader Reviews & Ratings Section */}
          <section
            className={`mt-12 pt-8 border-t ${
              darkMode ? "border-zinc-800" : "border-amber-200"
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold">
                Reader Reviews ({bookReviews.length})
              </h2>
              {bookStat && (
                <span className="text-sm font-semibold text-amber-500">
                  Average: ★ {bookStat.avg} / 5
                </span>
              )}
            </div>

            <form
              onSubmit={handleSubmitReview}
              className={`border rounded-xl p-4 mb-6 space-y-3 ${
                darkMode
                  ? "bg-zinc-900 border-zinc-800"
                  : "bg-white border-amber-200"
              }`}
            >
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  placeholder="Your name (optional)"
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  className={`border rounded-lg px-3 py-2 text-sm flex-1 ${
                    darkMode
                      ? "bg-zinc-950 border-zinc-700 text-zinc-100"
                      : "bg-white border-gray-300 text-gray-900"
                  }`}
                />
                <div className="flex items-center gap-1">
                  <span
                    className={`text-xs mr-1 ${
                      darkMode ? "text-zinc-400" : "text-gray-600"
                    }`}
                  >
                    Rating:
                  </span>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      className={`text-lg px-1 cursor-pointer ${
                        star <= rating
                          ? "text-amber-500"
                          : darkMode
                          ? "text-zinc-700"
                          : "text-gray-300"
                      }`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={3}
                placeholder="Share your thoughts on this work..."
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                required
                className={`w-full border rounded-lg p-3 text-sm ${
                  darkMode
                    ? "bg-zinc-950 border-zinc-700 text-zinc-100"
                    : "bg-white border-gray-300 text-gray-900"
                }`}
              />

              <button
                type="submit"
                disabled={submittingReview}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-lg text-xs cursor-pointer disabled:opacity-50"
              >
                {submittingReview ? "Posting..." : "Post Review"}
              </button>
            </form>

            {bookReviews.length === 0 ? (
              <p className={`text-sm ${darkMode ? "text-zinc-400" : "text-gray-500"}`}>
                No reviews yet. Be the first reader to leave a review!
              </p>
            ) : (
              <div className="space-y-3">
                {bookReviews.map((rev) => (
                  <div
                    key={rev.id}
                    className={`border rounded-lg p-4 ${
                      darkMode
                        ? "bg-zinc-900 border-zinc-800"
                        : "bg-white border-amber-200/80"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold text-sm">{rev.reviewer}</span>
                      <span className="text-xs text-amber-500 font-bold">
                        {"★".repeat(rev.rating)}
                        {"☆".repeat(5 - rev.rating)}
                      </span>
                    </div>
                    <p
                      className={`text-sm whitespace-pre-line ${
                        darkMode ? "text-zinc-300" : "text-gray-700"
                      }`}
                    >
                      {rev.comment}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>
    );
  }
   // --- AUTHOR PROFILE VIEW ---
  if (selectedAuthor) {
    const authorBooks = books.filter(
      (b) =>
        (selectedAuthor.authorId && b.authorId === selectedAuthor.authorId) ||
        b.author?.toLowerCase() === selectedAuthor.name.toLowerCase()
    );
    const isIndieAuthor =
      Boolean(selectedAuthor.authorId) ||
      authorBooks.some((b) => b.category === "Indie Writer");

    return (
      <div
        className={`min-h-screen ${
          darkMode ? "bg-zinc-950 text-zinc-100" : "bg-white text-gray-900"
        }`}
      >
        <main className="p-8 max-w-6xl mx-auto">
          <button
            onClick={handleCloseBook}
            className={`text-sm font-medium hover:underline mb-6 cursor-pointer ${
              darkMode ? "text-indigo-400" : "text-indigo-600"
            }`}
          >
            ← Back to Library
          </button>

          <div
            className={`flex flex-col sm:flex-row items-start sm:items-center gap-5 p-6 rounded-2xl border mb-8 ${
              darkMode ? "bg-zinc-900 border-zinc-800" : "bg-gray-50 border-gray-200"
            }`}
          >
            <AuthorAvatar
              authorName={selectedAuthor.name}
              photoUrl={selectedAuthor.photoUrl}
              size="lg"
            />
            <div>
              <span
                className={`text-xs font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                  isIndieAuthor
                    ? "bg-violet-600/20 text-violet-400"
                    : "bg-emerald-600/20 text-emerald-500"
                }`}
              >
                {isIndieAuthor ? "Community Author" : "Classic Author"}
              </span>
              <h1 className="text-2xl md:text-3xl font-bold mt-1">
                {selectedAuthor.name}
              </h1>
              <p className={`text-sm mt-1 ${darkMode ? "text-zinc-400" : "text-gray-600"}`}>
                {authorBooks.length} {authorBooks.length === 1 ? "work" : "works"} available in OpenShelf
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {authorBooks.map((book) => {
              const isUserWork = book.category === "Indie Writer";
              const isBookmarked = bookmarkedIds.includes(book.id);
              const bookLang = (book.language || "en").toUpperCase();
              const stat = ratingStatsByBook[book.id];

              return (
                <div
                  key={book.id}
                  onClick={() => handleOpenBook(book)}
                  className={`border rounded-xl p-4 cursor-pointer flex flex-col justify-between ${
                    darkMode
                      ? "bg-zinc-900 border-zinc-800 hover:border-zinc-600"
                      : "bg-white border-gray-200 hover:border-gray-400"
                  }`}
                >
                  <div>
                    <BookCoverCard
                      book={book}
                      isUserWork={isUserWork}
                      isBookmarked={isBookmarked}
                      bookLang={bookLang}
                      onToggleBookmark={toggleBookmark}
                    />
                    <div className="flex items-center justify-between gap-1">
                      <h2 className="font-semibold text-sm line-clamp-1">{book.title}</h2>
                      {stat && (
                        <span className="text-[11px] font-semibold text-amber-500 shrink-0">
                          ★ {stat.avg}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </main>
      </div>
    );
  }

 // --- LIBRARY CATALOG VIEW ---
  return (
    <div
      className={`min-h-screen transition-colors duration-200 ${
        darkMode
          ? "bg-[#0B0D12] text-zinc-100"
          : "bg-[#FAF7F2] text-stone-900"
      }`}
    >
      {/* Subtle Top Accent Ribbon */}
      <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 via-orange-500 to-indigo-600" />

      <main className="px-5 py-8 md:p-10 max-w-6xl mx-auto">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between mb-8 gap-6">
          <div>
            <OpenShelfLogo darkMode={darkMode} />
            <h1 className="font-serif text-4xl md:text-5xl font-bold tracking-tight mt-1">
              OpenShelf{" "}
              <span className="bg-gradient-to-r from-amber-600 to-indigo-600 bg-clip-text text-transparent">
                Library
              </span>
            </h1>
            <p
              className={`mt-1.5 text-sm md:text-base ${
                darkMode ? "text-zinc-400" : "text-stone-600"
              }`}
            >
              Read and share free stories.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              placeholder="Search title or author..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`border rounded-xl px-4 py-2.5 text-sm shadow-xs focus:outline-none focus:ring-2 focus:ring-amber-500/40 ${
                darkMode
                  ? "bg-[#131620] border-zinc-800 text-zinc-100 placeholder-zinc-500"
                  : "bg-white border-stone-300 text-stone-900 placeholder-stone-400"
              }`}
            />
            <button
              onClick={toggleDarkMode}
              title="Toggle Dark Mode"
              className={`px-3.5 py-2.5 rounded-xl text-sm font-medium border cursor-pointer shadow-xs ${
                darkMode
                  ? "bg-[#131620] border-zinc-800 text-amber-300 hover:bg-zinc-800"
                  : "bg-white border-stone-300 text-stone-800 hover:bg-stone-100"
              }`}
            >
              {darkMode ? "☀️ Light" : "🌙 Dark"}
            </button>

            {user ? (
              <>
                <button
                  onClick={() => setShowPublishForm(!showPublishForm)}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2.5 rounded-xl text-sm cursor-pointer"
                >
                  {showPublishForm ? "Close Editor" : "+ Publish Your Work"}
                </button>
                <button
                  onClick={() =>
                    handleOpenAuthor(
                      user.displayName || "My Works",
                      user.uid,
                      user.photoURL
                    )
                  }
                  title="View your author profile"
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                    darkMode
                      ? "bg-[#131620] border-zinc-800 text-zinc-200"
                      : "bg-white border-stone-300 text-stone-800"
                  }`}
                >
                  <AuthorAvatar
                    authorName={user.displayName || "Author"}
                    photoUrl={user.photoURL}
                    size="sm"
                  />
                  <span className="hidden sm:inline">{user.displayName?.split(" ")[0]}</span>
                </button>
                <button
                  onClick={handleLogout}
                  className={`text-xs px-3 py-2.5 rounded-xl border cursor-pointer ${
                    darkMode
                      ? "border-zinc-800 text-zinc-400 hover:text-white"
                      : "border-stone-300 text-stone-600 hover:text-black"
                  }`}
                >
                  Sign Out
                </button>
              </>
            ) : (
              <button
                onClick={handleGoogleLogin}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2.5 rounded-xl text-sm cursor-pointer"
              >
                Sign in with Google to Publish
              </button>
            )}
          </div>
        </div>


        {/* Main Navigation Tabs */}
        <div
          className={`flex flex-wrap gap-2 mb-4 border-b pb-3 ${
            darkMode ? "border-zinc-800" : "border-gray-200"
          }`}
        >
          {MAIN_TABS.map((tab) => {
            const isActive = activeTab === tab.code;
            return (
              <button
                key={tab.code}
                onClick={() => {
                  setActiveTab(tab.code);
                  setActiveCategory("All");
                }}
                className={`px-4 py-1.5 rounded-full text-sm font-medium cursor-pointer ${
                  isActive
                    ? darkMode
                      ? "bg-white text-zinc-950"
                      : "bg-gray-900 text-white"
                    : darkMode
                    ? "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                }`}
              >
                {tab.label}{" "}
                <span
                  className={`text-xs ml-1 ${
                    isActive
                      ? darkMode
                        ? "text-zinc-600"
                        : "text-gray-300"
                      : darkMode
                      ? "text-zinc-500"
                      : "text-gray-500"
                  }`}
                >
                  ({tabCounts[tab.code] || 0})
                </span>
              </button>
            );
          })}
        </div>
{/* Sort Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs mb-4">
          <span className={darkMode ? "text-zinc-400" : "text-gray-500"}>Sort by:</span>
          {[
            { id: "featured", label: "⭐ Most Famous" },
            { id: "rating", label: "★ Top Rated" },
            { id: "newest", label: "🕒 Newest" },
          ].map((opt) => (
            <button
              key={opt.id}
              onClick={() => setSortBy(opt.id as "featured" | "rating" | "newest")}
              className={`px-3 py-1 rounded-full font-medium cursor-pointer ${
                sortBy === opt.id
                  ? "bg-amber-500 text-white"
                  : darkMode
                  ? "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Sub-Category Pills */}
        {activeTab !== "user_works" && availableCategories.length > 1 && (
          <div className="flex flex-wrap gap-2 mb-8">
            {availableCategories.map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  activeCategory === cat
                    ? "bg-indigo-600 text-white"
                    : darkMode
                    ? "bg-zinc-900 text-indigo-300 hover:bg-zinc-800"
                    : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                }`}
              >
                {cat === "Indie Writer" ? "User Works" : cat}
              </button>
            ))}
          </div>
        )}

        {/* User Publish Form */}
        {showPublishForm && (
          <form
            onSubmit={handlePublish}
            className={`mb-10 p-6 border rounded-xl space-y-4 ${
              darkMode
                ? "bg-zinc-900 border-zinc-800"
                : "bg-indigo-50/50 border-indigo-100"
            }`}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Publish Your Original Work</h2>
              <span
                className={`text-xs font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full ${
                  darkMode
                    ? "bg-violet-950 text-violet-300"
                    : "bg-violet-100 text-violet-800"
                }`}
              >
                Section: User Works
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <input
                type="text"
                placeholder="Work Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className={`border rounded-lg px-4 py-2 text-sm ${
                  darkMode
                    ? "bg-zinc-950 border-zinc-700 text-zinc-100"
                    : "bg-white border-gray-300 text-gray-900"
                }`}
              />
              <input
                type="text"
                placeholder="Author / Pen Name"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                required
                className={`border rounded-lg px-4 py-2 text-sm ${
                  darkMode
                    ? "bg-zinc-950 border-zinc-700 text-zinc-100"
                    : "bg-white border-gray-300 text-gray-900"
                }`}
              />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className={`border rounded-lg px-4 py-2 text-sm ${
                  darkMode
                    ? "bg-zinc-950 border-zinc-700 text-zinc-100"
                    : "bg-white border-gray-300 text-gray-900"
                }`}
              >
                <option value="en">English</option>
                <option value="ml">മലയാളം (Malayalam)</option>
                <option value="hi">हिन्दी (Hindi)</option>
              </select>
              <input
                type="url"
                placeholder="Cover Image URL (optional)"
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                className={`border rounded-lg px-4 py-2 text-sm ${
                  darkMode
                    ? "bg-zinc-950 border-zinc-700 text-zinc-100"
                    : "bg-white border-gray-300 text-gray-900"
                }`}
              />
            </div>

            <textarea
              rows={8}
              placeholder="Write or paste your full story, poem, or book here..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required
              className={`w-full border rounded-lg p-4 text-sm font-serif ${
                darkMode
                  ? "bg-zinc-950 border-zinc-700 text-zinc-100"
                  : "bg-white border-gray-300 text-gray-900"
              }`}
            />
            <button
              type="submit"
              disabled={publishing}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-6 py-2.5 rounded-lg text-sm cursor-pointer disabled:opacity-50"
            >
              {publishing ? "Publishing..." : "Publish to User Works"}
            </button>
          </form>
        )}

        {loading ? (
          <p className={darkMode ? "text-zinc-400" : "text-gray-500"}>
            Loading library...
          </p>
        ) : filteredBooks.length === 0 ? (
          <p className={darkMode ? "text-zinc-400" : "text-gray-500"}>
            {activeTab === "bookmarks"
              ? "No bookmarked books yet. Click the star icon on any book to save it here!"
              : activeTab === "user_works"
              ? "No user works published yet. Click '+ Publish Your Work' to be the first!"
              : "No books found in this category yet."}
          </p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {filteredBooks.map((book) => {
              const isUserWork = book.category === "Indie Writer";
              const isBookmarked = bookmarkedIds.includes(book.id);
              const savedPageNum = savedPages[book.id];
              const bookLang = (book.language || "en").toUpperCase();
              const stat = ratingStatsByBook[book.id];

              return (
                <div
                  key={book.id}
                  onClick={() => handleOpenBook(book)}
                  className={`group border rounded-2xl p-3.5 cursor-pointer flex flex-col justify-between transition-transform duration-150 hover:-translate-y-1 shadow-xs [content-visibility:auto] [contain-intrinsic-size:320px] ${
                    darkMode
                      ? "bg-[#131620] border-zinc-800/90 hover:border-amber-500/40"
                      : "bg-white border-stone-200/90 hover:border-amber-500/50 hover:shadow-md"
                  }`}
                >
                  <div>
                    <BookCoverCard
                      book={book}
                      isUserWork={isUserWork}
                      isBookmarked={isBookmarked}
                      bookLang={bookLang}
                      onToggleBookmark={toggleBookmark}
                    />

                    <div className="flex items-center justify-between gap-1">
                      <h2 className="font-semibold text-sm line-clamp-1">{book.title}</h2>
                      {stat && (
                        <span className="text-[11px] font-semibold text-amber-500 shrink-0">
                          ★ {stat.avg} ({stat.count})
                        </span>
                      )}
                    </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                      <button
                        type="button"
                        onClick={(e) =>
                          handleOpenAuthor(
                            book.author,
                            book.authorId,
                            book.authorPhoto,
                            e
                          )
                        }
                        className={`text-xs text-left line-clamp-1 hover:underline cursor-pointer ${
                          darkMode
                            ? "text-zinc-400 hover:text-indigo-400"
                            : "text-gray-500 hover:text-indigo-600"
                        }`}
                      >
                        {book.author}
                      </button>

                      {user && book.authorId === user.uid && (
                        <button
                          type="button"
                          onClick={(e) => handleDeleteBook(book.id, e)}
                          className="text-[11px] text-red-500 hover:underline shrink-0 cursor-pointer"
                        >
                          Delete
                        </button>
                      )}
                    </div>

                  </div>

                  {savedPageNum > 0 && (
                    <p
                      className={`text-[11px] font-medium mt-2 ${
                        darkMode ? "text-indigo-400" : "text-indigo-600"
                      }`}
                    >
                      Continue on Page {savedPageNum + 1} →
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}