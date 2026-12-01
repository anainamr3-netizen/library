
"use client";
import { useEffect, useState } from "react";
import { db } from "./firebase";
import {
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";

const gh = "https://raw.githubusercontent.com/GITenberg";
const CLASSIC_SOURCES = [
  { title: "Pride and Prejudice", author: "Jane Austen", url: `${gh}/Pride-and-Prejudice_1342/master/1342.txt` },
  { title: "Frankenstein", author: "Mary Shelley", url: `${gh}/Frankenstein_84/master/84.txt` },
  { title: "Dracula", author: "Bram Stoker", url: `${gh}/Dracula_345/master/345.txt` },
  { title: "Moby-Dick", author: "Herman Melville", url: `${gh}/Moby-Dick--Or-The-Whale_2701/master/2701.txt` },
  { title: "Alice's Adventures in Wonderland", author: "Lewis Carroll", url: `${gh}/Alice-s-Adventures-in-Wonderland_11/master/11.txt` },
  { title: "The Picture of Dorian Gray", author: "Oscar Wilde", url: `${gh}/The-Picture-of-Dorian-Gray_174/master/174.txt` },
  { title: "The Adventures of Sherlock Holmes", author: "Arthur Conan Doyle", url: `${gh}/The-Adventures-of-Sherlock-Holmes_1661/master/1661.txt` },
  { title: "The Time Machine", author: "H. G. Wells", url: `${gh}/The-Time-Machine_35/master/35.txt` },
];

export default function Home() {
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("All");
  const [books, setBooks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPublishForm, setShowPublishForm] = useState(false);
  const [readingBook, setReadingBook] = useState<any | null>(null);
  const [fontSize, setFontSize] = useState(18);
  const [page, setPage] = useState(0);
  
  const [publishing, setPublishing] = useState(false);
  const [importStatus, setImportStatus] = useState("");

  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [category, setCategory] = useState("Indie Writer");
  const [content, setContent] = useState("");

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

  const handleAutoImport = async () => {
    setPublishing(true);
    for (let i = 0; i < CLASSIC_SOURCES.length; i++) {
      const book = CLASSIC_SOURCES[i];
      setImportStatus(`Importing (${i + 1}/8): ${book.title}...`);
      try {
        const res = await fetch(book.url);
        if (!res.ok) continue;
        const text = await res.text();
        await addDoc(collection(db, "books"), {
          title: book.title,
          author: book.author,
          category: "Classic",
          content: text.slice(0, 900000),
          createdAt: serverTimestamp(),
        });
      } catch (e) {
        console.error(e);
      }
    }
    setImportStatus("");
    setPublishing(false);
    setShowPublishForm(false);
    fetchBooks();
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

  const filteredBooks = books.filter((book) => {
    const matchesSearch =
      book.title?.toLowerCase().includes(search.toLowerCase()) ||
      book.author?.toLowerCase().includes(search.toLowerCase());
    const matchesTab =
      activeTab === "All" || (book.category || "Indie Writer") === activeTab;
    return matchesSearch && matchesTab;
  });
   if (readingBook) {
    const cleanText = readingBook.content
      .replace(/^[\s\S]*?\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[\s\S]*?\*\*\*\s*/i, "")
      .replace(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[\s\S]*$/i, "")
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
          {/* Top Bar (non-sticky so GPU never flickers on scroll) */}
          <div className="flex items-center justify-between mb-6 py-3 border-b border-amber-200">
            <button
              onClick={() => {
                setReadingBook(null);
                setPage(0);
              }}
              className="text-sm font-medium text-indigo-600 hover:underline cursor-pointer"
            >
              ← Back to Library
            </button>
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500 mr-2">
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
              <span className="text-xs uppercase tracking-wider text-indigo-600 font-semibold">
                {readingBook.category || "Indie Writer"}
              </span>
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
                setPage((p) => Math.max(0, p - 1));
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
                setPage((p) => Math.min(totalPages - 1, p + 1));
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
          <p className="text-gray-600">Full public domain classics & independent writers.</p>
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
            {showPublishForm ? "Close Editor" : "+ Publish / Import Book"}
          </button>
        </div>
      </div>

      <div className="flex gap-2 mb-8 border-b pb-3">
        {["All", "Classic", "Indie Writer"].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition cursor-pointer ${
              activeTab === tab
                ? "bg-gray-900 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            {tab === "All" ? "All Books" : tab === "Classic" ? "Public Domain Classics" : "Indie Writers"}
          </button>
        ))}
      </div>

      {showPublishForm && (
        <form
          onSubmit={handlePublish}
          className="mb-10 p-6 border border-indigo-100 bg-indigo-50/50 rounded-xl space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-gray-900">Publish or Import a Book</h2>
            <button
              type="button"
              disabled={publishing}
              onClick={handleAutoImport}
              className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-3 py-1.5 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {importStatus || "⚡ Auto-Import 8 Classics"}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="border border-gray-300 bg-white rounded-lg px-4 py-2 text-sm"
            >
              <option value="Indie Writer">Indie Writer</option>
              <option value="Classic">Public Domain Classic</option>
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
        <p className="text-gray-500">No books yet. Click "+ Publish / Import Book" to add one!</p>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          {filteredBooks.map((book) => {
            const isClassic = book.category === "Classic";
            return (
              <div
                key={book.id}
                onClick={() => setReadingBook(book)}
                className="border rounded-xl p-4 shadow-sm hover:shadow-lg transition bg-white group cursor-pointer"
              >
                <div
                  className={`w-full h-56 rounded-lg mb-3 p-4 flex flex-col justify-between bg-gradient-to-br ${
                    isClassic ? "from-emerald-800 to-slate-900" : "from-violet-700 to-fuchsia-950"
                  } text-white shadow-inner group-hover:scale-[1.02] transition-transform`}
                >
                  <span className="text-[10px] uppercase tracking-widest opacity-80 border-b border-white/20 pb-1">
                    {book.category || "Indie Writer"}
                  </span>
                  <h3 className="font-serif text-lg font-bold leading-snug line-clamp-3">
                    {book.title}
                  </h3>
                  <p className="text-xs opacity-90 italic">{book.author}</p>
                </div>
                <h2 className="font-semibold text-sm line-clamp-1">{book.title}</h2>
                <p className="text-xs text-gray-500 mt-0.5">{book.author}</p>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
