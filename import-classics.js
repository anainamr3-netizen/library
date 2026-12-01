const dns = require("node:dns");
dns.setDefaultResultOrder("ipv4first");

const { createClient } = require("@supabase/supabase-js");

const projectRef = "muxinuwupkpcpondfzwr";
const supabase = createClient(
  `https://${projectRef}.supabase.co`,
  "sb_publishable_0TQZkvZ6HALUvxSLSLjnPQ_5osktZ5D"
);

const base = "https://raw.githubusercontent.com/GITenberg";
const BOOKS = [
  { title: "Pride and Prejudice", author: "Jane Austen", url: `${base}/Pride-and-Prejudice_1342/master/1342.txt` },
  { title: "Frankenstein", author: "Mary Shelley", url: `${base}/Frankenstein_84/master/84.txt` },
  { title: "Dracula", author: "Bram Stoker", url: `${base}/Dracula_345/master/345.txt` },
  { title: "Moby-Dick", author: "Herman Melville", url: `${base}/Moby-Dick--Or-The-Whale_2701/master/2701.txt` },
  { title: "Alice's Adventures in Wonderland", author: "Lewis Carroll", url: `${base}/Alice-s-Adventures-in-Wonderland_11/master/11.txt` },
  { title: "The Picture of Dorian Gray", author: "Oscar Wilde", url: `${base}/The-Picture-of-Dorian-Gray_174/master/174.txt` },
  { title: "The Adventures of Sherlock Holmes", author: "Arthur Conan Doyle", url: `${base}/The-Adventures-of-Sherlock-Holmes_1661/master/1661.txt` },
  { title: "The Time Machine", author: "H. G. Wells", url: `${base}/The-Time-Machine_35/master/35.txt` },
];

async function importAll() {
  for (const book of BOOKS) {
    console.log("Downloading:", book.title);
    try {
      const res = await fetch(book.url, {
        headers: { "User-Agent": "Mozilla/5.0" }
      });
      if (!res.ok) {
        console.log("HTTP Error:", book.title, res.status);
        continue;
      }
      const text = await res.text();

      const { error } = await supabase.from("books").insert([
        {
          title: book.title,
          author: book.author,
          category: "Classic",
          content: text,
        },
      ]);

      if (error) {
        console.log("DB Error:", book.title, error.message);
      } else {
        console.log("Imported:", book.title);
      }
    } catch (err) {
      console.log("Failed:", book.title, err.cause?.message || err.message);
    }
  }
  console.log("All done!");
}

importAll();