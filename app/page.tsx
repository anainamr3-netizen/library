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

const LANGUAGE_TABS = [
  { code: "all", label: "All Languages" },
  { code: "en", label: "English" },
  { code: "ml", label: "മലയാളം" },
  { code: "hi", label: "हिन्दी" },
  { code: "bookmarks", label: "🔖 Bookmarks" },
];

export default function Home() {
  const [search, setSearch] = useState("");
  const [activeLang, setActiveLang] = useState("all");
  const [activeCategory, setActiveCategory] = useState("All");
  const [books, setBooks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPublishForm, setShowPublishForm] = useState(false);
  const [readingBook, setReadingBook] = useState<any | null>(null);
  const [fontSize, setFontSize] = useState(18);
  const [page, setPage] = useState(0);

  // Bookmarks (array of book IDs) & saved page progress (map of bookId -> page index)
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [savedPages, setSavedPages] = useState<Record<string, number>>({});

  const [publishing, setPublishing] = useState(false);

  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [category, setCategory] = useState("Indie Writer");
  const [language, setLanguage] = useState("en");
  const [content, setContent] = useState("");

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

  const fetchBooks = async () => {
    setLoading(true);
    try {
      const q = query(collection(db, "books"), orderBy("createdAt", "desc"));
      const snapshot = await getDocs(q);
      const list = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      setBooks(list);
    } catch (e) {
      console.error("Error loading books:", e);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchBooks();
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

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !author.trim() || !content.trim()) return;
    setPublishing(true);

    try {
      await addDoc(collection(db, "books"), {
        title,
        author,
        category,
        language,
        content: content.slice(0, 900000),
        createdAt: serverTimestamp(),
      });
      setTitle("");
      setAuthor("");
      setContent("");
      setShowPublishForm(false);
      fetchBooks();
    } catch (err: any) {
      alert("Error saving book: " + err.message);
    }
    setPublishing(false);
  };

  // Tab counts
  const langCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: books.length,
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

  // Dynamic category list for the selected tab
  const availableCategories = useMemo(() => {
    const set = new Set<string>(["All"]);
    for (const book of books) {
      const code = book.language || "en";
      const matchesTab =
        activeLang === "all"
          ? true
          : activeLang === "bookmarks"
          ? bookmarkedIds.includes(book.id)
          : code === activeLang;
      if (matchesTab) {
        set.add(book.category || "Indie Writer");
      }
    }
    return Array.from(set);
  }, [books, activeLang, bookmarkedIds]);

  const filteredBooks = books.filter((book) => {
    const bookLang = book.language || "en";
    const matchesTab =
      activeLang === "all"
        ? true
        : activeLang === "bookmarks"
        ? bookmarkedIds.includes(book.id)
        : bookLang === activeLang;
    const matchesCategory =
      activeCategory === "All" || (book.category || "Indie Writer") === activeCategory;
    const matchesSearch =
      book.title?.toLowerCase().includes(search.toLowerCase()) ||
      book.author?.toLowerCase().includes(search.toLowerCase());
    return matchesTab && matchesCategory && matchesSearch;
  });

  if (readingBook) {
    const isBookmarked = bookmarkedIds.includes(readingBook.id);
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
      <div className="min-h-screen bg-stone-100 text-gray-900">
        <main className="p-6 md:p-12 max-w-3xl mx-auto min-h-screen bg-amber-50 shadow-sm">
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
                className={`px-3 py-1 rounded-md text-xs font-medium border transition cursor-pointer ${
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
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wider text-indigo-600 font-semibold">
                  {readingBook.category || "Indie Writer"}
                </span>
                <span className="text-[11px] uppercase px-2 py-0.5 rounded bg-amber-200/70 text-amber-900 font-medium">
                  {readingBook.language || "en"}
                </span>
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
        </main>
      </div>
    );
  }

  return (
    <main className="p-8 max-w-6xl mx-auto min-h-screen bg-white text-gray-900">
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4">
        <div>
          <h1 className="text-3xl font-bold">OpenShelf Library</h1>
          <p className="text-gray-600">
            Public domain classics & independent writers in English, Malayalam, and Hindi.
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
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-lg text-sm transition cursor-pointer"
          >
            {showPublishForm ? "Close Editor" : "+ Publish Book"}
          </button>
        </div>
      </div>

      {/* Language & Bookmarks Tabs */}
      <div className="flex flex-wrap gap-2 mb-4 border-b pb-3">
        {LANGUAGE_TABS.map((tab) => {
          const isActive = activeLang === tab.code;
          return (
            <button
              key={tab.code}
              onClick={() => {
                setActiveLang(tab.code);
                setActiveCategory("All");
              }}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition cursor-pointer ${
                isActive
                  ? "bg-gray-900 text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              {tab.label}{" "}
              <span className={`text-xs ml-1 ${isActive ? "text-gray-300" : "text-gray-500"}`}>
                ({langCounts[tab.code] || 0})
              </span>
            </button>
          );
        })}
      </div>

      {/* Category / Genre Filter Pills */}
      <div className="flex flex-wrap gap-2 mb-8">
        {availableCategories.map((cat) => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
              activeCategory === cat
                ? "bg-indigo-600 text-white"
                : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {showPublishForm && (
        <form
          onSubmit={handlePublish}
          className="mb-10 p-6 border border-indigo-100 bg-indigo-50/50 rounded-xl space-y-4"
        >
          <h2 className="text-xl font-bold text-gray-900">Publish a Book</h2>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <input
              type="text"
              placeholder="Book Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="border border-gray-300 bg-white rounded-lg px-4 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Author Name"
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
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="border border-gray-300 bg-white rounded-lg px-4 py-2 text-sm"
            >
              <option value="Indie Writer">Indie Writer</option>
              <option value="Classic">Public Domain Classic</option>
              <option value="Poetry">Poetry</option>
            </select>
          </div>

          <textarea
            rows={8}
            placeholder="Paste full book text here..."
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
            {publishing ? "Saving..." : "Save to Library"}
          </button>
        </form>
      )}

      {loading ? (
        <p className="text-gray-500">Loading library...</p>
      ) : filteredBooks.length === 0 ? (
        <p className="text-gray-500">
          {activeLang === "bookmarks"
            ? "No bookmarked books yet. Click the star icon on any book to save it here!"
            : "No books found in this category yet."}
        </p>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          {filteredBooks.map((book) => {
            const isIndie = book.category === "Indie Writer";
            const isBookmarked = bookmarkedIds.includes(book.id);
            const savedPageNum = savedPages[book.id];
            const bookLang = (book.language || "en").toUpperCase();

            return (
              <div
                key={book.id}
                onClick={() => handleOpenBook(book)}
                className="border rounded-xl p-4 shadow-sm hover:shadow-lg transition bg-white group cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div
                    className={`w-full h-56 rounded-lg mb-3 p-4 flex flex-col justify-between bg-gradient-to-br ${
                      isIndie ? "from-violet-700 to-fuchsia-950" : "from-emerald-800 to-slate-900"
                    } text-white shadow-inner group-hover:scale-[1.02] transition-transform`}
                  >
                    <div className="flex items-center justify-between text-[10px] uppercase tracking-widest opacity-90 border-b border-white/20 pb-1">
                      <span className="truncate">{book.category || "Classic"}</span>
                      <div className="flex items-center gap-1.5 ml-1">
                        <span className="px-1.5 py-0.5 rounded bg-white/15 font-semibold">
                          {bookLang}
                        </span>
                        <button
                          type="button"
                          title={isBookmarked ? "Remove bookmark" : "Bookmark book"}
                          onClick={(e) => toggleBookmark(book.id, e)}
                          className={`px-1.5 py-0.5 rounded text-xs transition cursor-pointer ${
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

                  <h2 className="font-semibold text-sm line-clamp-1">{book.title}</h2>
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
