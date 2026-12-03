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
  limit,
  startAfter,
  increment,
  serverTimestamp,
} from "firebase/firestore";
import { signInWithPopup, signOut, onAuthStateChanged, User } from "firebase/auth";

const LANGUAGE_OPTIONS = [
  { code: "all", label: "All Languages" },
  { code: "en", label: "English" },
  { code: "ml", label: "മലയാളം" },
  { code: "hi", label: "हिन्दी" },
];

interface Review {
  id: string;
  bookId: string;
  reviewer: string;
  rating: number;
  comment: string;
  createdAt?: any;
}

interface AuthorProfile {
  id: string;
  name: string;
  photoUrl?: string | null;
  bio?: string | null;
  bookCount?: number;
  languages?: string[];
}

function toAuthorSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}]+/gu, "-")
    .replace(/^-|-$/g, "");
}

function getCharsPerPage(fontSize: number): number {
  const scaled = Math.round(2500 * (18 / Math.max(14, fontSize)));
  return Math.max(1200, Math.min(3400, scaled));
}

function OpenShelfLogo({ darkMode }: { darkMode: boolean }) {
  return (
    <div className="inline-flex items-center gap-3">
      <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400/90 via-stone-400/70 to-emerald-500/80 p-[1.5px] shadow-sm">
        <div
          className={`w-full h-full rounded-[14px] flex items-center justify-center ${
            darkMode ? "bg-[#1E1E22]" : "bg-[#FAF9F6]"
          }`}
        >
          <svg
            viewBox="0 0 32 32"
            fill="none"
            className="w-5 h-5"
            aria-hidden="true"
          >
            <path
              d="M4 8.5C4 7.67 4.67 7 5.5 7H13C14.66 7 16 8.34 16 10V24.5C16 23.4 15.1 22.5 14 22.5H5.5C4.67 22.5 4 21.83 4 21V8.5Z"
              fill={darkMode ? "#E7C675" : "#B47B2B"}
              fillOpacity="0.92"
            />
            <path
              d="M28 8.5C28 7.67 27.33 7 26.5 7H19C17.34 7 16 8.34 16 10V24.5C16 23.4 16.9 22.5 18 22.5H26.5C27.33 22.5 28 21.83 28 21V8.5Z"
              fill={darkMode ? "#9BB0A5" : "#4E6E5D"}
              fillOpacity="0.92"
            />
            <path d="M15 6H17V15L16 13.8L15 15V6Z" fill="#D97757" />
          </svg>
        </div>
      </div>
      <span className="font-serif text-2xl font-semibold tracking-tight">
        OpenShelf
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
      : "w-12 h-12 text-sm";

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
        className={`${dims} rounded-full object-cover border border-white/15 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-full bg-stone-600 text-stone-100 font-semibold flex items-center justify-center shrink-0`}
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
    ? "bg-gradient-to-br from-[#3D354B] via-[#2A2634] to-[#1D1C22]"
    : bookLang === "ML"
    ? "bg-gradient-to-br from-[#2B3E38] via-[#202E2A] to-[#191E1D]"
    : bookLang === "HI"
    ? "bg-gradient-to-br from-[#4A3B2C] via-[#332920] to-[#1E1B18]"
    : "bg-gradient-to-br from-[#36393F] via-[#26282C] to-[#1B1C1F]";

  return (
    <div
      className={`relative w-full h-52 rounded-2xl mb-3 overflow-hidden flex flex-col justify-between ${fallbackTheme} text-stone-100`}
    >
      <div className="absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/30 via-white/10 to-transparent z-20 pointer-events-none" />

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

      {/* Frosted iOS Top Pill Overlay */}
      <div className="relative z-10 flex items-center justify-between px-3 py-2.5 bg-gradient-to-b from-black/55 to-transparent text-[10px] tracking-wider uppercase">
        <span className="truncate font-medium px-2 py-0.5 rounded-full bg-black/35 backdrop-blur-md text-stone-200">
          {isUserWork ? "Indie" : book.category || "Classic"}
        </span>
        <div className="flex items-center gap-1.5 ml-1">
          <span className="px-2 py-0.5 rounded-full bg-black/35 backdrop-blur-md font-medium text-stone-200">
            {bookLang}
          </span>
          <button
            type="button"
            title={isBookmarked ? "Remove bookmark" : "Save book"}
            onClick={(e) => onToggleBookmark(book.id, e)}
            className={`w-6 h-6 rounded-full flex items-center justify-center text-xs backdrop-blur-md transition cursor-pointer ${
              isBookmarked
                ? "bg-amber-300 text-stone-950 font-bold"
                : "bg-black/35 text-white hover:bg-black/55"
            }`}
          >
            {isBookmarked ? "★" : "☆"}
          </button>
        </div>
      </div>

      {/* Calm Typographic Cover Fallback */}
      {imgFailed && (
        <div className="relative z-10 px-4 pb-4 pt-2 flex-1 flex flex-col justify-between">
          <div>
            <div className="w-5 h-0.5 bg-amber-300/60 mb-2 rounded-full" />
            <h3 className="font-serif text-base font-semibold leading-snug line-clamp-3 tracking-tight text-stone-100">
              {book.title}
            </h3>
          </div>
          <p className="text-[11px] text-stone-300/80 line-clamp-1 pt-2 border-t border-white/10">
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
  "വീണപൂവ്", "നളിനി", "ലീല", "കരുണ", "ചണ്ഡാലഭിക്ഷുകി", "ദുരവസ്ഥ",
  "രമണൻ", "ഇന്ദുലേഖ", "മാർത്താണ്ഡവർമ്മ", "ഐതിഹ്യമാല", "അദ്ധ്യാത്മരാമായണം",
  "മഹാഭാരതം", "കുമാരനാശാൻ", "വള്ളത്തോൾ", "ചങ്ങമ്പുഴ", "എഴുത്തച്ഛൻ",
  "गोदान", "गबन", "निर्मला", "सेवासदन", "कफ़न", "पूस की रात", "ईदगाह",
  "कामायनी", "मधुशाला", "रश्मिरथी", "चन्द्रकान्ता", "गीतांजलि",
  "प्रेमचंद", "जयशंकर प्रसाद", "रवीन्द्रनाथ", "महादेवी वर्मा", "कबीर", "तुलसीदास",
];

function getPopularityScore(
  book: any,
  ratingStat?: { sum: number; count: number; avg: string }
): number {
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
  const [activeScene, setActiveScene] = useState<"all" | "user_works" | "bookmarks" | "authors">("all");
  const [selectedLang, setSelectedLang] = useState("all");
  const [activeCategory, setActiveCategory] = useState("All");
  const [sortBy, setSortBy] = useState<"featured" | "rating" | "newest">("featured");
  const [books, setBooks] = useState<any[]>([]);
  const [authorsList, setAuthorsList] = useState<AuthorProfile[]>([]);
  const [allReviews, setAllReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [visibleLimit, setVisibleLimit] = useState(24);
  const [showPublishForm, setShowPublishForm] = useState(false);
  const [readingBook, setReadingBook] = useState<any | null>(null);
  const [fontSize, setFontSize] = useState(18);
  const [user, setUser] = useState<User | null>(null);
  const [selectedAuthor, setSelectedAuthor] = useState<{
    name: string;
    authorId?: string | null;
    photoUrl?: string | null;
    bio?: string | null;
  } | null>(null);

  // Character-offset tracking so reading spot & bookmarks survive font-size changes
  const [charOffset, setCharOffset] = useState(0);
  const [darkMode, setDarkMode] = useState(true);

  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [savedOffsets, setSavedOffsets] = useState<Record<string, number>>({});
  const [spotBookmarks, setSpotBookmarks] = useState<Record<string, number>>({});

  const [publishing, setPublishing] = useState(false);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [language, setLanguage] = useState("en");
  const [coverUrl, setCoverUrl] = useState("");
  const [content, setContent] = useState("");

  const [reviewerName, setReviewerName] = useState("");
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    try {
      const rawBookmarks = localStorage.getItem("openshelf_bookmarks");
      if (rawBookmarks) setBookmarkedIds(JSON.parse(rawBookmarks));

      // Load character offsets (and seamlessly migrate any legacy page numbers)
      const rawOffsets = localStorage.getItem("openshelf_offsets_v1");
      if (rawOffsets) {
        setSavedOffsets(JSON.parse(rawOffsets));
      } else {
        const rawLegacyPages = localStorage.getItem("openshelf_pages");
        if (rawLegacyPages) {
          const parsedPages = JSON.parse(rawLegacyPages);
          const migrated: Record<string, number> = {};
          for (const [id, pg] of Object.entries(parsedPages)) {
            migrated[id] = Number(pg) * 2500;
          }
          setSavedOffsets(migrated);
          localStorage.setItem("openshelf_offsets_v1", JSON.stringify(migrated));
        }
      }

      const rawSpots = localStorage.getItem("openshelf_spot_bookmarks_v1");
      if (rawSpots) setSpotBookmarks(JSON.parse(rawSpots));

      const savedTheme = localStorage.getItem("openshelf_dark");
      if (savedTheme !== null) setDarkMode(savedTheme === "true");

      const cachedShelf = localStorage.getItem("openshelf_shelf_preview");
      if (cachedShelf) {
        const parsed = JSON.parse(cachedShelf);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setBooks(parsed);
          setLoading(false);
        }
      }

      const cachedAuthors = localStorage.getItem("openshelf_authors_v1");
      if (cachedAuthors) {
        const parsedAuthors = JSON.parse(cachedAuthors);
        if (Array.isArray(parsedAuthors)) setAuthorsList(parsedAuthors);
      }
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

  const updateSavedOffset = (bookId: string, newOffset: number) => {
    const safeOffset = Math.max(0, newOffset);
    setCharOffset(safeOffset);
    setSavedOffsets((prev) => {
      const updated = { ...prev, [bookId]: safeOffset };
      try {
        localStorage.setItem("openshelf_offsets_v1", JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const toggleSpotBookmark = (bookId: string, currentOffset: number) => {
    setSpotBookmarks((prev) => {
      const updated = { ...prev };
      if (updated[bookId] !== undefined && Math.abs(updated[bookId] - currentOffset) < 200) {
        delete updated[bookId];
      } else {
        updated[bookId] = currentOffset;
        if (!bookmarkedIds.includes(bookId)) {
          toggleBookmark(bookId);
        }
      }
      try {
        localStorage.setItem("openshelf_spot_bookmarks_v1", JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const fetchBooksAndReviews = async () => {
    try {
      const [reviewsSnap, authorsSnap] = await Promise.all([
        getDocs(query(collection(db, "reviews"), orderBy("createdAt", "desc"))),
        getDocs(collection(db, "authors")),
      ]);

      setAllReviews(
        reviewsSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Review, "id">),
        }))
      );

      const fetchedAuthors = authorsSnap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AuthorProfile, "id">),
        }))
        .sort((a, b) => (b.bookCount || 0) - (a.bookCount || 0));
      setAuthorsList(fetchedAuthors);
      try {
        localStorage.setItem("openshelf_authors_v1", JSON.stringify(fetchedAuthors));
      } catch {}

      // Stream ALL books in safe batches of 50 (no orderBy so books without createdAt are never excluded)
      const collected: any[] = [];
      let lastDoc: any = null;
      const BATCH_SIZE = 50;

      while (true) {
        const batchQuery = lastDoc
          ? query(collection(db, "books"), startAfter(lastDoc), limit(BATCH_SIZE))
          : query(collection(db, "books"), limit(BATCH_SIZE));

        const snap = await getDocs(batchQuery);
        if (snap.empty) break;

        for (const d of snap.docs) {
          collected.push({ id: d.id, ...d.data() });
        }

        setBooks([...collected]);
        setLoading(false);

        if (collected.length <= BATCH_SIZE) {
          try {
            const lightCache = collected
              .slice(0, 24)
              .map(({ content: _c, ...meta }: any) => meta);
            localStorage.setItem("openshelf_shelf_preview", JSON.stringify(lightCache));
          } catch {}
        }

        if (snap.docs.length < BATCH_SIZE) break;
        lastDoc = snap.docs[snap.docs.length - 1];
      }
    } catch (e) {
      console.error("Error loading data:", e);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchBooksAndReviews();
  }, []);

  const authorsByName = useMemo(() => {
    const map = new Map<string, AuthorProfile>();
    for (const a of authorsList) {
      if (a.name) map.set(a.name.trim().toLowerCase(), a);
    }
    return map;
  }, [authorsList]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        const displayName = firebaseUser.displayName || "Indie Author";
        setAuthor((prev) => prev || displayName);
        setReviewerName((prev) => prev || displayName);
        try {
          const slug = toAuthorSlug(displayName) || firebaseUser.uid;
          await setDoc(
            doc(db, "authors", slug),
            {
              name: displayName,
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
    const enriched = authorsByName.get((name || "").trim().toLowerCase());
    setReadingBook(null);
    setSelectedAuthor({
      name,
      authorId,
      photoUrl: photoUrl || enriched?.photoUrl || null,
      bio: enriched?.bio || null,
    });
    window.history.pushState({ author: name }, "", `?author=${encodeURIComponent(name)}`);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const bookId = params.get("book");
      if (!bookId) {
        setReadingBook(null);
        setCharOffset(0);
      } else {
        const found = books.find((b) => b.id === bookId);
        if (found) {
          setReadingBook(found);
          setCharOffset(savedOffsets[found.id] ?? spotBookmarks[found.id] ?? 0);
        }
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [books, savedOffsets, spotBookmarks]);

  useEffect(() => {
    if (books.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const bookId = params.get("book");
    if (bookId && !readingBook) {
      const found = books.find((b) => b.id === bookId && b.content);
      if (found) {
        setReadingBook(found);
        setCharOffset(savedOffsets[found.id] ?? spotBookmarks[found.id] ?? 0);
      }
    }
  }, [books]);

  const handleOpenBook = (book: any) => {
    if (!book.content) return;
    setReadingBook(book);
    setCharOffset(savedOffsets[book.id] ?? spotBookmarks[book.id] ?? 0);
    window.history.pushState({ bookId: book.id }, "", `?book=${book.id}`);
    window.scrollTo({ top: 0 });
  };

  const handleCloseBook = () => {
    setReadingBook(null);
    setSelectedAuthor(null);
    setCharOffset(0);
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
      const cleanAuthor = author.trim();
      await addDoc(collection(db, "books"), {
        title: title.trim(),
        author: cleanAuthor,
        authorId: user.uid,
        authorPhoto: user.photoURL || null,
        category: "Indie Writer",
        language,
        coverUrl: coverUrl.trim() || null,
        content: content.slice(0, 900000),
        createdAt: serverTimestamp(),
      });

      const authorSlug = toAuthorSlug(cleanAuthor) || user.uid;
      await setDoc(
        doc(db, "authors", authorSlug),
        {
          name: cleanAuthor,
          photoUrl: user.photoURL || null,
          bookCount: increment(1),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      setTitle("");
      setCoverUrl("");
      setContent("");
      setShowPublishForm(false);
      setActiveScene("user_works");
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

  const filteredAuthors = useMemo(() => {
    return authorsList.filter((a) => {
      const matchesLang =
        selectedLang === "all" ||
        !a.languages ||
        a.languages.length === 0 ||
        a.languages.includes(selectedLang);
      const matchesSearch =
        !search.trim() ||
        a.name?.toLowerCase().includes(search.toLowerCase()) ||
        a.bio?.toLowerCase().includes(search.toLowerCase());
      return matchesLang && matchesSearch;
    });
  }, [authorsList, selectedLang, search]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>(["All"]);
    for (const book of books) {
      const code = book.language || "en";
      const matchesScene =
        activeScene === "all" || activeScene === "authors"
          ? true
          : activeScene === "user_works"
          ? book.category === "Indie Writer"
          : bookmarkedIds.includes(book.id);
      const matchesLang = selectedLang === "all" || code === selectedLang;
      if (matchesScene && matchesLang) {
        set.add(book.category || "Indie Writer");
      }
    }
    return Array.from(set);
  }, [books, activeScene, selectedLang, bookmarkedIds]);

  const filteredBooks = useMemo(() => {
    const matched = books.filter((book) => {
      const bookLang = book.language || "en";
      const matchesScene =
        activeScene === "all" || activeScene === "authors"
          ? true
          : activeScene === "user_works"
          ? book.category === "Indie Writer"
          : bookmarkedIds.includes(book.id);
      const matchesLang = selectedLang === "all" || bookLang === selectedLang;
      const matchesCategory =
        activeCategory === "All" || (book.category || "Indie Writer") === activeCategory;
      const matchesSearch =
        book.title?.toLowerCase().includes(search.toLowerCase()) ||
        book.author?.toLowerCase().includes(search.toLowerCase());
      return matchesScene && matchesLang && matchesCategory && matchesSearch;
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
  }, [books, activeScene, selectedLang, activeCategory, search, bookmarkedIds, sortBy, ratingStatsByBook]);

  // --- READER VIEW + CHARACTER-OFFSET MEMORY & SPOT BOOKMARKS ---
  if (readingBook) {
    const bookReviews = allReviews.filter((r) => r.bookId === readingBook.id);
    const bookStat = ratingStatsByBook[readingBook.id];
    const authorMeta = authorsByName.get((readingBook.author || "").trim().toLowerCase());

    const cleanText = (readingBook.content || "")
      .replace(/^[\s\S]*?\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[\s\S]*?\*\*\*\s*/i, "")
      .replace(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[\s\S]*$/i, "")
      .replace(/&#(\d+);/g, (_: string, d: string) =>
        Number(d) === 160 ? " " : Number(d) === 8203 ? "" : String.fromCharCode(Number(d))
      )
      .trim();

    const charsPerPage = getCharsPerPage(fontSize);
    const totalPages = Math.max(1, Math.ceil(cleanText.length / charsPerPage));
    const safeOffset = Math.max(0, Math.min(charOffset, Math.max(0, cleanText.length - 1)));
    const safePage = Math.min(totalPages - 1, Math.floor(safeOffset / charsPerPage));

    const pageStart = safePage * charsPerPage;
    const pageText = cleanText.slice(pageStart, pageStart + charsPerPage);

    const savedSpotOffset = spotBookmarks[readingBook.id];
    const hasSpotHere =
      savedSpotOffset !== undefined &&
      savedSpotOffset >= pageStart &&
      savedSpotOffset < pageStart + charsPerPage;

    return (
      <div
        className={`min-h-screen transition-colors ${
          darkMode ? "bg-[#161618] text-stone-100" : "bg-[#F5F3EE] text-stone-900"
        }`}
      >
        <main className="px-5 py-6 md:p-12 max-w-2xl mx-auto">
          {/* Frosted iOS Top Bar */}
          <div
            className={`sticky top-3 z-30 flex flex-wrap items-center justify-between gap-2 mb-8 px-4 py-2.5 rounded-2xl backdrop-blur-xl border ${
              darkMode
                ? "bg-[#222225]/85 border-white/10"
                : "bg-white/80 border-stone-200/80 shadow-xs"
            }`}
          >
            <button
              onClick={handleCloseBook}
              className="text-sm font-medium text-amber-500 hover:opacity-80 cursor-pointer"
            >
              ‹ Library
            </button>
            <div className="flex items-center gap-1.5">
              <button
                onClick={toggleDarkMode}
                className={`px-2.5 py-1 rounded-full text-xs cursor-pointer ${
                  darkMode
                    ? "bg-white/10 text-stone-200"
                    : "bg-stone-100 text-stone-700"
                }`}
              >
                {darkMode ? "☀️" : "🌙"}
              </button>
              <button
                onClick={() => toggleSpotBookmark(readingBook.id, pageStart)}
                title="Bookmark this exact spot"
                className={`px-3 py-1 rounded-full text-xs font-medium cursor-pointer ${
                  hasSpotHere
                    ? "bg-amber-300 text-stone-950 font-semibold"
                    : darkMode
                    ? "bg-white/10 text-stone-200"
                    : "bg-stone-100 text-stone-700"
                }`}
              >
                {hasSpotHere ? "🔖 Marked" : "🔖 Mark Spot"}
              </button>
              {savedSpotOffset !== undefined && !hasSpotHere && (
                <button
                  onClick={() => updateSavedOffset(readingBook.id, savedSpotOffset)}
                  title="Jump to saved spot"
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-500/20 text-amber-400 cursor-pointer"
                >
                  Go to Mark
                </button>
              )}
              <span className={`text-xs mx-1.5 ${darkMode ? "text-stone-400" : "text-stone-500"}`}>
                {safePage + 1}/{totalPages}
              </span>
              <button
                onClick={() => setFontSize((s) => Math.max(14, s - 2))}
                className={`w-7 h-7 rounded-full text-xs cursor-pointer ${
                  darkMode ? "bg-white/10" : "bg-stone-100"
                }`}
              >
                A-
              </button>
              <button
                onClick={() => setFontSize((s) => Math.min(28, s + 2))}
                className={`w-7 h-7 rounded-full text-xs cursor-pointer ${
                  darkMode ? "bg-white/10" : "bg-stone-100"
                }`}
              >
                A+
              </button>
            </div>
          </div>

          {safePage === 0 && (
            <div className="mb-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] uppercase tracking-widest font-semibold text-amber-500">
                  {readingBook.category === "Indie Writer"
                    ? "Indie Work"
                    : readingBook.category || "Classic"}
                </span>
                <span
                  className={`text-[11px] uppercase px-2.5 py-0.5 rounded-full font-medium ${
                    darkMode
                      ? "bg-white/10 text-stone-300"
                      : "bg-stone-200/70 text-stone-700"
                  }`}
                >
                  {readingBook.language || "en"}
                </span>
                {bookStat && (
                  <span className="text-xs font-medium text-amber-400">
                    ★ {bookStat.avg} ({bookStat.count})
                  </span>
                )}
              </div>
              <h1 className="text-3xl font-serif font-bold mt-2 mb-2 leading-tight">
                {readingBook.title}
              </h1>
              <button
                type="button"
                onClick={() =>
                  handleOpenAuthor(
                    readingBook.author,
                    readingBook.authorId,
                    readingBook.authorPhoto || authorMeta?.photoUrl
                  )
                }
                className={`mt-1 inline-flex items-center gap-2 text-sm hover:opacity-80 cursor-pointer ${
                  darkMode ? "text-stone-300" : "text-stone-600"
                }`}
              >
                <AuthorAvatar
                  authorName={readingBook.author}
                  photoUrl={readingBook.authorPhoto || authorMeta?.photoUrl}
                  size="sm"
                />
                <span>{readingBook.author} ›</span>
              </button>
            </div>
          )}

          <div
            style={{ fontSize: `${fontSize}px` }}
            className={`whitespace-pre-wrap font-serif leading-relaxed min-h-[60vh] ${
              darkMode ? "text-stone-200" : "text-stone-800"
            }`}
          >
            {pageText}
          </div>

          {/* Page Turn Controls */}
          <div
            className={`flex items-center justify-between mt-10 pt-6 border-t ${
              darkMode ? "border-white/10" : "border-stone-200"
            }`}
          >
            <button
              disabled={safePage === 0}
              onClick={() => {
                const prevPage = Math.max(0, safePage - 1);
                updateSavedOffset(readingBook.id, prevPage * charsPerPage);
                window.scrollTo({ top: 0 });
              }}
              className={`px-5 py-2.5 rounded-full text-sm font-medium disabled:opacity-35 cursor-pointer ${
                darkMode
                  ? "bg-[#232327] text-stone-200"
                  : "bg-white text-stone-800 shadow-xs"
              }`}
            >
              ‹ Previous
            </button>
            <span className={`text-xs ${darkMode ? "text-stone-400" : "text-stone-500"}`}>
              Page {safePage + 1} of {totalPages}
            </span>
            <button
              disabled={safePage >= totalPages - 1}
              onClick={() => {
                const nextPage = Math.min(totalPages - 1, safePage + 1);
                updateSavedOffset(readingBook.id, nextPage * charsPerPage);
                window.scrollTo({ top: 0 });
              }}
              className="px-5 py-2.5 rounded-full bg-amber-300 text-stone-950 text-sm font-semibold disabled:opacity-35 cursor-pointer"
            >
              Next ›
            </button>
          </div>

          {/* Reader Reviews */}
          <section
            className={`mt-12 pt-8 border-t ${
              darkMode ? "border-white/10" : "border-stone-200"
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold">
                Reader Notes ({bookReviews.length})
              </h2>
              {bookStat && (
                <span className="text-sm font-medium text-amber-400">
                  ★ {bookStat.avg} / 5
                </span>
              )}
            </div>

            <form
              onSubmit={handleSubmitReview}
              className={`rounded-3xl p-5 mb-6 space-y-3 ${
                darkMode ? "bg-[#222226]" : "bg-white shadow-xs"
              }`}
            >
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  placeholder="Your name (optional)"
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  className={`rounded-2xl px-4 py-2.5 text-sm flex-1 focus:outline-none ${
                    darkMode
                      ? "bg-[#161618] text-stone-100 placeholder-stone-500"
                      : "bg-stone-100 text-stone-900 placeholder-stone-400"
                  }`}
                />
                <div className="flex items-center gap-1 px-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      className={`text-lg px-1 cursor-pointer ${
                        star <= rating
                          ? "text-amber-400"
                          : darkMode
                          ? "text-stone-700"
                          : "text-stone-300"
                      }`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={3}
                placeholder="Share a reflection on this work..."
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                required
                className={`w-full rounded-2xl p-3.5 text-sm focus:outline-none ${
                  darkMode
                    ? "bg-[#161618] text-stone-100 placeholder-stone-500"
                    : "bg-stone-100 text-stone-900 placeholder-stone-400"
                }`}
              />

              <button
                type="submit"
                disabled={submittingReview}
                className="bg-amber-300 hover:bg-amber-200 text-stone-950 font-semibold px-5 py-2 rounded-full text-xs cursor-pointer disabled:opacity-50"
              >
                {submittingReview ? "Posting..." : "Post Note"}
              </button>
            </form>

            {bookReviews.length === 0 ? (
              <p className={`text-sm ${darkMode ? "text-stone-400" : "text-stone-500"}`}>
                No notes yet. Leave the first reflection above.
              </p>
            ) : (
              <div className="space-y-3">
                {bookReviews.map((rev) => (
                  <div
                    key={rev.id}
                    className={`rounded-2xl p-4 ${
                      darkMode ? "bg-[#222226]" : "bg-white shadow-xs"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold text-sm">{rev.reviewer}</span>
                      <span className="text-xs text-amber-400">
                        {"★".repeat(rev.rating)}
                      </span>
                    </div>
                    <p
                      className={`text-sm whitespace-pre-line ${
                        darkMode ? "text-stone-300" : "text-stone-700"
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

  // --- AUTHOR PROFILE VIEW (Only place showing book count) ---
  if (selectedAuthor) {
    const authorBooks = books.filter(
      (b) =>
        (selectedAuthor.authorId && b.authorId === selectedAuthor.authorId) ||
        b.author?.toLowerCase() === selectedAuthor.name.toLowerCase()
    );
    const isIndieAuthor =
      Boolean(selectedAuthor.authorId) ||
      authorBooks.some((b) => b.category === "Indie Writer");
    const enrichedAuthor = authorsByName.get(selectedAuthor.name.trim().toLowerCase());
    const displayBio = selectedAuthor.bio || enrichedAuthor?.bio;
    const displayPhoto = selectedAuthor.photoUrl || enrichedAuthor?.photoUrl;

    return (
      <div
        className={`min-h-screen ${
          darkMode ? "bg-[#161618] text-stone-100" : "bg-[#F4F3EF] text-stone-900"
        }`}
      >
        <main className="p-6 md:p-10 max-w-5xl mx-auto">
          <button
            onClick={handleCloseBook}
            className="text-sm font-medium text-amber-500 hover:opacity-80 mb-6 cursor-pointer"
          >
            ‹ Library
          </button>

          <div
            className={`flex flex-col sm:flex-row items-start sm:items-center gap-5 p-6 rounded-3xl mb-8 ${
              darkMode
                ? "bg-gradient-to-br from-[#343127] via-[#242326] to-[#1E1E22]"
                : "bg-gradient-to-br from-[#EAE3CE] via-[#F4F1E8] to-white shadow-xs"
            }`}
          >
            <AuthorAvatar
              authorName={selectedAuthor.name}
              photoUrl={displayPhoto}
              size="lg"
            />
            <div className="flex-1 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-amber-500">
                {isIndieAuthor ? "Indie Writer" : "Classic Author"}
              </span>
              <h1 className="text-2xl md:text-3xl font-serif font-bold mt-1">
                {selectedAuthor.name}
              </h1>
              <p className={`text-sm mt-1 ${darkMode ? "text-stone-400" : "text-stone-600"}`}>
                {authorBooks.length} {authorBooks.length === 1 ? "book" : "books"} in OpenShelf
              </p>
              {displayBio && (
                <p
                  className={`text-xs md:text-sm mt-3 leading-relaxed max-w-2xl ${
                    darkMode ? "text-stone-300" : "text-stone-700"
                  }`}
                >
                  {displayBio}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-5">
            {authorBooks.map((book) => {
              const isUserWork = book.category === "Indie Writer";
              const isBookmarked = bookmarkedIds.includes(book.id);
              const bookLang = (book.language || "en").toUpperCase();
              const stat = ratingStatsByBook[book.id];

              return (
                <div
                  key={book.id}
                  onClick={() => handleOpenBook(book)}
                  className={`rounded-3xl p-3 cursor-pointer flex flex-col justify-between transition ${
                    darkMode
                      ? "bg-[#222226] hover:bg-[#29292E]"
                      : "bg-white hover:shadow-md shadow-xs"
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
                    <div className="flex items-center justify-between gap-1 px-1">
                      <h2 className="font-semibold text-sm line-clamp-1">{book.title}</h2>
                      {stat && (
                        <span className="text-[11px] font-medium text-amber-400 shrink-0">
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
      className={`min-h-screen pb-24 md:pb-12 transition-colors duration-200 ${
        darkMode ? "bg-[#161618] text-stone-100" : "bg-[#F4F3EF] text-stone-900"
      }`}
    >
      <main className="px-4 pt-5 pb-8 md:p-10 max-w-5xl mx-auto">
        {/* Top Ambient Header Card */}
        <div
          className={`rounded-[28px] p-5 md:p-7 mb-7 transition-all ${
            darkMode
              ? "bg-gradient-to-br from-[#4B4431] via-[#2C2B27] to-[#202023] shadow-lg shadow-black/25"
              : "bg-gradient-to-br from-[#E7DEC3] via-[#EFECE2] to-white shadow-sm"
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <OpenShelfLogo darkMode={darkMode} />
              <p
                className={`text-xs mt-1 ${
                  darkMode ? "text-stone-300/80" : "text-stone-600"
                }`}
              >
                Distraction-free reading for classics & indie stories
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={toggleDarkMode}
                title="Toggle Theme"
                className={`w-10 h-10 rounded-full flex items-center justify-center text-sm backdrop-blur-md transition cursor-pointer ${
                  darkMode
                    ? "bg-white/10 hover:bg-white/20 text-amber-200"
                    : "bg-black/5 hover:bg-black/10 text-stone-800"
                }`}
              >
                {darkMode ? "☀️" : "🌙"}
              </button>

              {user ? (
                <>
                  <button
                    onClick={() => setShowPublishForm(!showPublishForm)}
                    title="Publish Work"
                    className={`w-10 h-10 rounded-full flex items-center justify-center text-lg font-medium backdrop-blur-md transition cursor-pointer ${
                      showPublishForm
                        ? "bg-amber-300 text-stone-950"
                        : darkMode
                        ? "bg-white/15 hover:bg-white/25 text-white"
                        : "bg-stone-900 text-white"
                    }`}
                  >
                    +
                  </button>
                  <button
                    onClick={() =>
                      handleOpenAuthor(
                        user.displayName || "My Works",
                        user.uid,
                        user.photoURL
                      )
                    }
                    className="rounded-full p-0.5 bg-white/15 cursor-pointer"
                  >
                    <AuthorAvatar
                      authorName={user.displayName || "Author"}
                      photoUrl={user.photoURL}
                      size="sm"
                    />
                  </button>
                  <button
                    onClick={handleLogout}
                    className={`hidden sm:inline-block text-xs px-3 py-2 rounded-full cursor-pointer ${
                      darkMode
                        ? "bg-white/10 text-stone-300 hover:text-white"
                        : "bg-black/5 text-stone-700"
                    }`}
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <button
                  onClick={handleGoogleLogin}
                  className={`px-4 py-2 rounded-full text-xs font-semibold backdrop-blur-md cursor-pointer ${
                    darkMode
                      ? "bg-white/15 hover:bg-white/25 text-white"
                      : "bg-stone-900 text-white"
                  }`}
                >
                  Sign In
                </button>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              placeholder={
                activeScene === "authors"
                  ? "Search authors..."
                  : "Search titles or authors..."
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`flex-1 rounded-2xl px-4 py-2.5 text-sm focus:outline-none backdrop-blur-md ${
                darkMode
                  ? "bg-black/25 text-stone-100 placeholder-stone-400"
                  : "bg-white/80 text-stone-900 placeholder-stone-400"
              }`}
            />
            <select
              value={selectedLang}
              onChange={(e) => {
                setSelectedLang(e.target.value);
                setActiveCategory("All");
              }}
              aria-label="Filter by language"
              className={`rounded-2xl px-4 py-2.5 text-sm font-medium focus:outline-none cursor-pointer backdrop-blur-md ${
                darkMode
                  ? "bg-black/25 text-stone-200"
                  : "bg-white/80 text-stone-800"
              }`}
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option
                  key={opt.code}
                  value={opt.code}
                  className={darkMode ? "bg-[#222226] text-stone-100" : "bg-white text-stone-900"}
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* MY SHELVES (Clean Icons, No Global Counters) */}
        <div className="mb-6">
          <p
            className={`text-[11px] font-semibold uppercase tracking-[0.16em] mb-3 px-1 ${
              darkMode ? "text-stone-400" : "text-stone-500"
            }`}
          >
            Shelves
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              {
                id: "all",
                label: "All Books",
                icon: "📚",
                orb: "from-amber-300 via-orange-300 to-rose-400",
              },
              {
                id: "authors",
                label: "Authors",
                icon: "👤",
                orb: "from-sky-300 via-blue-400 to-indigo-500",
              },
              {
                id: "user_works",
                label: "Indie Works",
                icon: "✍️",
                orb: "from-violet-300 via-indigo-400 to-slate-600",
              },
              {
                id: "bookmarks",
                label: "Saved",
                icon: "★",
                orb: "from-emerald-300 via-teal-400 to-cyan-600",
              },
            ].map((scene) => {
              const active = activeScene === scene.id;
              return (
                <button
                  key={scene.id}
                  onClick={() => {
                    setActiveScene(scene.id as "all" | "user_works" | "bookmarks" | "authors");
                    setActiveCategory("All");
                  }}
                  className={`rounded-3xl p-3.5 flex flex-col items-center justify-center text-center transition cursor-pointer ${
                    active
                      ? darkMode
                        ? "bg-gradient-to-b from-[#6B6145] to-[#4A4331] text-white shadow-md"
                        : "bg-gradient-to-b from-[#E5D9B6] to-[#D6C79C] text-stone-950 shadow-sm"
                      : darkMode
                      ? "bg-[#222226] hover:bg-[#29292E] text-stone-200"
                      : "bg-white hover:bg-stone-50 text-stone-800 shadow-xs"
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-full bg-gradient-to-br ${scene.orb} mb-2.5 shadow-inner flex items-center justify-center text-base text-stone-950`}
                  >
                    {scene.icon}
                  </div>
                  <span className="text-xs font-semibold tracking-tight">
                    {scene.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sort & Genre Filter Pills */}
        {activeScene !== "authors" && (
          <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-6 no-scrollbar">
            {[
              { id: "featured", label: "Featured" },
              { id: "rating", label: "Top Rated" },
              { id: "newest", label: "Recent" },
            ].map((opt) => (
              <button
                key={opt.id}
                onClick={() => setSortBy(opt.id as "featured" | "rating" | "newest")}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium shrink-0 transition cursor-pointer ${
                  sortBy === opt.id
                    ? darkMode
                      ? "bg-amber-300 text-stone-950 font-semibold"
                      : "bg-stone-900 text-white"
                    : darkMode
                    ? "bg-[#222226] text-stone-300"
                    : "bg-white text-stone-600 shadow-xs"
                }`}
              >
                {opt.label}
              </button>
            ))}

            {activeScene !== "user_works" &&
              availableCategories
                .filter((c) => c !== "All")
                .map((cat) => (
                  <button
                    key={cat}
                    onClick={() =>
                      setActiveCategory(activeCategory === cat ? "All" : cat)
                    }
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium shrink-0 transition cursor-pointer ${
                      activeCategory === cat
                        ? darkMode
                          ? "bg-stone-100 text-stone-950 font-semibold"
                          : "bg-stone-800 text-white"
                        : darkMode
                        ? "bg-[#222226] text-stone-400"
                        : "bg-white text-stone-600 shadow-xs"
                    }`}
                  >
                    {cat === "Indie Writer" ? "Indie" : cat}
                  </button>
                ))}
          </div>
        )}

        {/* User Publish Form */}
        {showPublishForm && (
          <form
            onSubmit={handlePublish}
            className={`mb-8 p-6 rounded-3xl space-y-4 ${
              darkMode ? "bg-[#222226]" : "bg-white shadow-sm"
            }`}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-serif font-bold">Publish Original Work</h2>
              <button
                type="button"
                onClick={() => setShowPublishForm(false)}
                className="text-xs text-stone-400 hover:text-stone-200 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                type="text"
                placeholder="Work Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className={`rounded-2xl px-4 py-2.5 text-sm focus:outline-none ${
                  darkMode ? "bg-[#161618] text-stone-100" : "bg-stone-100 text-stone-900"
                }`}
              />
              <input
                type="text"
                placeholder="Author / Pen Name"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                required
                className={`rounded-2xl px-4 py-2.5 text-sm focus:outline-none ${
                  darkMode ? "bg-[#161618] text-stone-100" : "bg-stone-100 text-stone-900"
                }`}
              />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className={`rounded-2xl px-4 py-2.5 text-sm focus:outline-none ${
                  darkMode ? "bg-[#161618] text-stone-100" : "bg-stone-100 text-stone-900"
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
                className={`rounded-2xl px-4 py-2.5 text-sm focus:outline-none ${
                  darkMode ? "bg-[#161618] text-stone-100" : "bg-stone-100 text-stone-900"
                }`}
              />
            </div>

            <textarea
              rows={7}
              placeholder="Write or paste your full story, poem, or book..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required
              className={`w-full rounded-2xl p-4 text-sm font-serif focus:outline-none ${
                darkMode ? "bg-[#161618] text-stone-100" : "bg-stone-100 text-stone-900"
              }`}
            />
            <button
              type="submit"
              disabled={publishing}
              className="bg-amber-300 hover:bg-amber-200 text-stone-950 font-semibold px-6 py-2.5 rounded-full text-sm cursor-pointer disabled:opacity-50"
            >
              {publishing ? "Publishing..." : "Publish to Indie Works"}
            </button>
          </form>
        )}

        {/* AUTHORS DIRECTORY GRID */}
        {activeScene === "authors" ? (
          filteredAuthors.length === 0 ? (
            <div
              className={`rounded-3xl p-8 text-center text-sm ${
                darkMode ? "bg-[#222226] text-stone-400" : "bg-white text-stone-500"
              }`}
            >
              No authors match your search.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredAuthors.map((authProfile) => (
                <button
                  key={authProfile.id}
                  type="button"
                  onClick={() =>
                    handleOpenAuthor(authProfile.name, null, authProfile.photoUrl)
                  }
                  className={`rounded-3xl p-4 flex items-start gap-3.5 text-left transition-all hover:-translate-y-0.5 cursor-pointer ${
                    darkMode
                      ? "bg-[#222226] hover:bg-[#29292E]"
                      : "bg-white hover:shadow-md shadow-xs"
                  }`}
                >
                  <AuthorAvatar
                    authorName={authProfile.name}
                    photoUrl={authProfile.photoUrl}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-sm line-clamp-1">
                      {authProfile.name}
                    </h3>
                    <p
                      className={`text-xs mt-1.5 line-clamp-2 leading-relaxed ${
                        darkMode ? "text-stone-400" : "text-stone-600"
                      }`}
                    >
                      {authProfile.bio || "Explore works on OpenShelf"}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )
        ) : loading && books.length === 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-5">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className={`rounded-3xl p-3 animate-pulse ${
                  darkMode ? "bg-[#222226]" : "bg-white"
                }`}
              >
                <div
                  className={`w-full h-52 rounded-2xl mb-3 ${
                    darkMode ? "bg-[#2C2C32]" : "bg-stone-200"
                  }`}
                />
                <div
                  className={`h-3.5 w-3/4 rounded-full mb-2 ${
                    darkMode ? "bg-[#2C2C32]" : "bg-stone-200"
                  }`}
                />
                <div
                  className={`h-3 w-1/2 rounded-full ${
                    darkMode ? "bg-[#2C2C32]" : "bg-stone-200"
                  }`}
                />
              </div>
            ))}
          </div>
        ) : filteredBooks.length === 0 ? (
          <div
            className={`rounded-3xl p-8 text-center text-sm ${
              darkMode ? "bg-[#222226] text-stone-400" : "bg-white text-stone-500"
            }`}
          >
            {activeScene === "bookmarks"
              ? "No saved books yet. Tap the star on any cover to save it here."
              : activeScene === "user_works"
              ? "No indie works published yet. Tap + at the top to share yours."
              : "No books match your filter."}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-5">
              {filteredBooks.slice(0, visibleLimit).map((book) => {
                const isUserWork = book.category === "Indie Writer";
                const isBookmarked = bookmarkedIds.includes(book.id);
                const savedOffsetVal = savedOffsets[book.id] || 0;
                const bookLang = (book.language || "en").toUpperCase();
                const stat = ratingStatsByBook[book.id];

                return (
                  <div
                    key={book.id}
                    onClick={() => handleOpenBook(book)}
                    className={`group rounded-3xl p-3 cursor-pointer flex flex-col justify-between transition-all duration-150 hover:-translate-y-0.5 [content-visibility:auto] [contain-intrinsic-size:300px] ${
                      darkMode
                        ? "bg-[#222226] hover:bg-[#29292E]"
                        : "bg-white hover:shadow-md shadow-xs"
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

                      <div className="flex items-center justify-between gap-1 px-1">
                        <h2 className="font-semibold text-sm line-clamp-1">
                          {book.title}
                        </h2>
                        {stat && (
                          <span className="text-[11px] font-medium text-amber-400 shrink-0">
                            ★ {stat.avg}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-0.5 px-1">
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
                            darkMode ? "text-stone-400" : "text-stone-500"
                          }`}
                        >
                          {book.author}
                        </button>

                        {user && book.authorId === user.uid && (
                          <button
                            type="button"
                            onClick={(e) => handleDeleteBook(book.id, e)}
                            className="text-[11px] text-rose-400 hover:underline shrink-0 cursor-pointer"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>

                    {savedOffsetVal > 0 && (
                      <p className="text-[11px] font-medium mt-2 px-1 text-amber-400">
                        Continue reading ›
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {visibleLimit < filteredBooks.length && (
              <div className="mt-8 flex justify-center">
                <button
                  onClick={() => setVisibleLimit((prev) => prev + 24)}
                  className={`px-6 py-2.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                    darkMode
                      ? "bg-[#222226] hover:bg-[#2C2C32] text-stone-200"
                      : "bg-white hover:bg-stone-100 text-stone-800 shadow-xs"
                  }`}
                >
                  Show More
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {/* Frosted iOS Bottom Tab Bar (Mobile) */}
      <nav
        className={`md:hidden fixed bottom-0 inset-x-0 z-40 border-t backdrop-blur-xl px-4 py-2.5 flex items-center justify-around ${
          darkMode
            ? "bg-[#19191C]/85 border-white/10 text-stone-400"
            : "bg-white/85 border-stone-200 text-stone-500"
        }`}
      >
        <button
          onClick={() => {
            setActiveScene("all");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className={`flex flex-col items-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            activeScene === "all" ? "text-amber-400" : ""
          }`}
        >
          <span className="text-base">📚</span>
          <span>Library</span>
        </button>

        <button
          onClick={() => {
            setActiveScene("authors");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className={`flex flex-col items-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            activeScene === "authors" ? "text-amber-400" : ""
          }`}
        >
          <span className="text-base">👤</span>
          <span>Authors</span>
        </button>

        <button
          onClick={() => {
            setActiveScene("user_works");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className={`flex flex-col items-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            activeScene === "user_works" ? "text-amber-400" : ""
          }`}
        >
          <span className="text-base">✍️</span>
          <span>Indie</span>
        </button>

        <button
          onClick={() => {
            setActiveScene("bookmarks");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className={`flex flex-col items-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            activeScene === "bookmarks" ? "text-amber-400" : ""
          }`}
        >
          <span className="text-base">★</span>
          <span>Saved</span>
        </button>

        <button
          onClick={() => {
            if (user) {
              setShowPublishForm((prev) => !prev);
              window.scrollTo({ top: 0, behavior: "smooth" });
            } else {
              handleGoogleLogin();
            }
          }}
          className="flex flex-col items-center gap-0.5 text-[10px] font-medium cursor-pointer"
        >
          <span className="text-base">＋</span>
          <span>{user ? "Publish" : "Sign In"}</span>
        </button>
      </nav>
    </div>
  );
}