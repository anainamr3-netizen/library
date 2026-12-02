"use client";
import { useEffect, useMemo, useState } from "react";
import { db } from "./firebase";
import {
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";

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

export default function Home() {
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("all");
  const [activeCategory, setActiveCategory] = useState("All");
  const [books, setBooks] = useState<any[]>([]);
  const [allReviews, setAllReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPublishForm, setShowPublishForm] = useState(false);
  const [readingBook, setReadingBook] = useState<any | null>(null);
  const [fontSize, setFontSize] = useState(18);
  const [page, setPage] = useState(0);

  // Bookmarks & saved page progress
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [savedPages, setSavedPages] = useState<Record<string, number>>({});

  // Publish form state (User Works / Indie Writer only)
  const [publishing, setPublishing] = useState(false);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [language, setLanguage] = useState("en");
  const [content, setContent] = useState("");

  // Review form state
  const [reviewerName, setReviewerName] = useState("");
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  // Load bookmarks and reading progress from localStorage
  useEffect(() => {
    try {
      const rawBookmarks = localStorage.getItem("openshelf_bookmarks");
      if (rawBookmarks) setBookmarkedIds(JSON.parse(rawBookmarks));

      const rawPages = localStorage.getItem("openshelf_pages");
      if (rawPages) setSavedPages(JSON.parse(rawPages));
    } catch (e) {
      console.error("Failed to load bookmarks from storage:", e);
    }
  }, []);

  const toggleBookmark = (bookId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setBookmarkedIds((prev) => {
      const exists = prev.includes(bookId);
      const updated = exists ? prev.filter((id) => id !== bookId) : [...prev, bookId];
      try {
        localStorage.setItem("openshelf_bookmarks", JSON.stringify(updated));
      } catch (err) {
        console.error(err);
      }
      return updated;
    });
  };

  const updateSavedPage = (bookId: string, newPage: number) => {
    setPage(newPage);
    setSavedPages((prev) => {
      const updated = { ...prev, [bookId]: newPage };
      try {
        localStorage.setItem("openshelf_pages", JSON.stringify(updated));
      } catch (err) {
        console.error(err);
      }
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

  // Sync browser back/forward buttons with reading view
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

  // Open book directly if URL already has ?book=<id> on initial load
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
    setPage(0);
    window.history.pushState({}, "", "/");
    window.scrollTo({ top: 0 });
  };

  // Publish strictly as Indie Writer / User Work
  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !author.trim() || !content.trim()) return;
    setPublishing(true);

    try {
      await addDoc(collection(db, "books"), {
        title: title.trim(),
        author: author.trim(),
        category: "Indie Writer",
        language,
        content: content.slice(0, 900000),
        createdAt: serverTimestamp(),
      });
      setTitle("");
      setAuthor("");
      setContent("");
      setShowPublishForm(false);
      setActiveTab("user_works");
      fetchBooksAndReviews();
    } catch (err: any) {
      alert("Error saving work: " + err.message);
    }
    setPublishing(false);
  };

  // Submit a reader review for the active book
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

  // Map bookId -> { avg, count } for fast lookup on cards & reader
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

  // Tab counts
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

  // Dynamic sub-category pills for the selected tab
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

  const filteredBooks = books.filter((book) => {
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
      <div className="min-h-screen bg-amber-50 text-gray-900">
        <main className="p-6 md:p-12 max-w-3xl mx-auto">
          {/* Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6 py-3 border-b border-amber-200">
            <button
              onClick={handleCloseBook}
              className="text-sm font-medium text-indigo-600 hover:underline cursor-pointer"
            >
              ← Back to Library
            </button>
            <div className="flex items-center gap-2">
              <button
                onClick={() => toggleBookmark(readingBook.id)}
                className={`px-3 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                  isBookmarked
                    ? "bg-amber-500 text-white border-amber-600"
                    : "bg-white text-gray-700 border-gray-300 hover:bg-amber-100"
                }`}
              >
                {isBookmarked ? "★ Bookmarked" : "☆ Bookmark"}
              </button>
              <span className="text-xs text-gray-500 mx-1">
                Page {safePage + 1} of {totalPages}
              </span>
              <button
                onClick={() => setFontSize((s) => Math.max(14, s - 2))}
                className="px-2.5 py-1 border rounded text-xs bg-white cursor-pointer"
              >
                A-
              </button>
              <button
                onClick={() => setFontSize((s) => Math.min(28, s + 2))}
                className="px-2.5 py-1 border rounded text-xs bg-white cursor-pointer"
              >
                A+
              </button>
            </div>
          </div>

          {safePage === 0 && (
            <div className="mb-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs uppercase tracking-wider text-indigo-600 font-semibold">
                  {readingBook.category === "Indie Writer" ? "User Work" : readingBook.category || "Classic"}
                </span>
                <span className="text-[11px] uppercase px-2 py-0.5 rounded bg-amber-200/70 text-amber-900 font-medium">
                  {readingBook.language || "en"}
                </span>
                {bookStat && (
                  <span className="text-xs font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded">
                    ★ {bookStat.avg} ({bookStat.count} {bookStat.count === 1 ? "review" : "reviews"})
                  </span>
                )}
              </div>
              <h1 className="text-3xl font-serif font-bold mt-1 mb-1">
                {readingBook.title}
              </h1>
              <p className="text-sm text-gray-600">By {readingBook.author}</p>
            </div>
          )}

          {/* Fast single-page text slice */}
          <div
            style={{ fontSize: `${fontSize}px` }}
            className="whitespace-pre-wrap font-serif leading-relaxed text-gray-900 min-h-[60vh]"
          >
            {pageText}
          </div>

          {/* Page Turn Controls */}
          <div className="flex items-center justify-between mt-10 pt-6 border-t border-amber-200">
            <button
              disabled={safePage === 0}
              onClick={() => {
                updateSavedPage(readingBook.id, Math.max(0, safePage - 1));
                window.scrollTo({ top: 0 });
              }}
              className="px-4 py-2 rounded-lg border bg-white text-sm font-medium disabled:opacity-40 cursor-pointer"
            >
              ← Previous Page
            </button>
            <span className="text-xs text-gray-500">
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
          <section className="mt-12 pt-8 border-t border-amber-200">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-900">
                Reader Reviews ({bookReviews.length})
              </h2>
              {bookStat && (
                <span className="text-sm font-semibold text-amber-700">
                  Average: ★ {bookStat.avg} / 5
                </span>
              )}
            </div>

            {/* Write a Review Form */}
            <form
              onSubmit={handleSubmitReview}
              className="bg-white border border-amber-200 rounded-xl p-4 mb-6 space-y-3"
            >
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  placeholder="Your name (optional)"
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  className="border border-gray-300 rounded-lg px-3 py-2 text-sm flex-1"
                />
                <div className="flex items-center gap-1">
                  <span className="text-xs text-gray-600 mr-1">Rating:</span>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      className={`text-lg px-1 cursor-pointer ${
                        star <= rating ? "text-amber-500" : "text-gray-300"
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
                className="w-full border border-gray-300 rounded-lg p-3 text-sm"
              />

              <button
                type="submit"
                disabled={submittingReview}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-lg text-xs cursor-pointer disabled:opacity-50"
              >
                {submittingReview ? "Posting..." : "Post Review"}
              </button>
            </form>

            {/* Existing Reviews List */}
            {bookReviews.length === 0 ? (
              <p className="text-sm text-gray-500">
                No reviews yet. Be the first reader to leave a review!
              </p>
            ) : (
              <div className="space-y-3">
                {bookReviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="bg-white border border-amber-200/80 rounded-lg p-4"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold text-sm text-gray-900">
                        {rev.reviewer}
                      </span>
                      <span className="text-xs text-amber-500 font-bold">
                        {"★".repeat(rev.rating)}
                        {"☆".repeat(5 - rev.rating)}
                      </span>
                    </div>
                    <p className="text-sm text-gray-700 whitespace-pre-line">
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

  // --- LIBRARY CATALOG VIEW ---
  return (
    <main className="p-8 max-w-6xl mx-auto min-h-screen bg-white text-gray-900">
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4">
        <div>
          <h1 className="text-3xl font-bold">OpenShelf Library</h1>
          <p className="text-gray-600">
            Public domain classics & community writers in English, Malayalam, and Hindi.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            placeholder="Search title or author..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="border border-gray-300 rounded-lg px-4 py-2 text-sm"
          />
          <button
            onClick={() => setShowPublishForm(!showPublishForm)}
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-lg text-sm cursor-pointer"
          >
            {showPublishForm ? "Close Editor" : "+ Publish Your Work"}
          </button>
        </div>
      </div>

      {/* Main Navigation Tabs (All, User Works, Languages, Bookmarks) */}
      <div className="flex flex-wrap gap-2 mb-4 border-b pb-3">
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
                  ? "bg-gray-900 text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              {tab.label}{" "}
              <span className={`text-xs ml-1 ${isActive ? "text-gray-300" : "text-gray-500"}`}>
                ({tabCounts[tab.code] || 0})
              </span>
            </button>
          );
        })}
      </div>

      {/* Sub-Category Pills (hidden when already inside User Works) */}
      {activeTab !== "user_works" && availableCategories.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-8">
          {availableCategories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                activeCategory === cat
                  ? "bg-indigo-600 text-white"
                  : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
              }`}
            >
              {cat === "Indie Writer" ? "User Works" : cat}
            </button>
          ))}
        </div>
      )}

      {/* User Publish Form (Indie Writer / User Works Only) */}
      {showPublishForm && (
        <form
          onSubmit={handlePublish}
          className="mb-10 p-6 border border-indigo-100 bg-indigo-50/50 rounded-xl space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-gray-900">Publish Your Original Work</h2>
            <span className="text-xs font-semibold uppercase tracking-wider bg-violet-100 text-violet-800 px-2.5 py-1 rounded-full">
              Section: User Works (Indie Writer)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              type="text"
              placeholder="Work Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="border border-gray-300 bg-white rounded-lg px-4 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Author / Pen Name"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              required
              className="border border-gray-300 bg-white rounded-lg px-4 py-2 text-sm"
            />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="border border-gray-300 bg-white rounded-lg px-4 py-2 text-sm"
            >
              <option value="en">English</option>
              <option value="ml">മലയാളം (Malayalam)</option>
              <option value="hi">हिन्दी (Hindi)</option>
            </select>
          </div>

          <textarea
            rows={8}
            placeholder="Write or paste your full story, poem, or book here..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
            className="w-full border border-gray-300 bg-white rounded-lg p-4 text-sm font-serif"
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
        <p className="text-gray-500">Loading library...</p>
      ) : filteredBooks.length === 0 ? (
        <p className="text-gray-500">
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
                className="border border-gray-200 hover:border-gray-400 rounded-xl p-4 bg-white cursor-pointer flex flex-col justify-between [content-visibility:auto] [contain-intrinsic-size:320px]"
              >
                <div>
                  <div
                    className={`w-full h-56 rounded-lg mb-3 p-4 flex flex-col justify-between ${
                      isUserWork ? "bg-violet-900" : "bg-emerald-900"
                    } text-white`}
                  >
                    <div className="flex items-center justify-between text-[10px] uppercase tracking-widest opacity-90 border-b border-white/20 pb-1">
                      <span className="truncate">
                        {isUserWork ? "User Work" : book.category || "Classic"}
                      </span>
                      <div className="flex items-center gap-1.5 ml-1">
                        <span className="px-1.5 py-0.5 rounded bg-white/15 font-semibold">
                          {bookLang}
                        </span>
                        <button
                          type="button"
                          title={isBookmarked ? "Remove bookmark" : "Bookmark book"}
                          onClick={(e) => toggleBookmark(book.id, e)}
                          className={`px-1.5 py-0.5 rounded text-xs cursor-pointer ${
                            isBookmarked
                              ? "bg-amber-400 text-gray-900 font-bold"
                              : "bg-white/15 text-white hover:bg-white/30"
                          }`}
                        >
                          {isBookmarked ? "★" : "☆"}
                        </button>
                      </div>
                    </div>

                    <h3 className="font-serif text-lg font-bold leading-snug line-clamp-3">
                      {book.title}
                    </h3>

                    <p className="text-xs opacity-90 italic line-clamp-1">{book.author}</p>
                  </div>

                  <div className="flex items-center justify-between gap-1">
                    <h2 className="font-semibold text-sm line-clamp-1">{book.title}</h2>
                    {stat && (
                      <span className="text-[11px] font-semibold text-amber-600 shrink-0">
                        ★ {stat.avg} ({stat.count})
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">{book.author}</p>
                </div>

                {savedPageNum > 0 && (
                  <p className="text-[11px] text-indigo-600 font-medium mt-2">
                    Continue on Page {savedPageNum + 1} →
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}