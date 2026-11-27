const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;

// 1. Инициализация папок для данных и файлов
const dataDir = path.join(__dirname, "data");
const uploadDir = path.join(__dirname, "uploads");
const dataFilePath = path.join(dataDir, "books.json");

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// 2. Функции для работы с хранилищем (JSON)
function loadBooks() {
  try {
    if (!fs.existsSync(dataFilePath)) {
      return [];
    }
    const data = fs.readFileSync(dataFilePath, "utf8");
    return JSON.parse(data || "[]");
  } catch (err) {
    console.error("Ошибка чтения books.json:", err.message);
    return [];
  }
}

function saveBooks(books) {
  try {
    fs.writeFileSync(dataFilePath, JSON.stringify(books, null, 2), "utf8");
  } catch (err) {
    console.error("Ошибка записи books.json:", err.message);
  }
}

function decodeFilename(name) {
  try {
    return Buffer.from(name, "latin1").toString("utf8");
  } catch (e) {
    return name;
  }
}

// 3. Настройка Multer для загрузки файлов
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e6);
    cb(null, uniqueSuffix + ext);
  },
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 25 * 1024 * 1024 },
});

// 4. Вспомогательные функции для форматирования
function formatDate(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr + "T00:00:00");
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function getDateStatus(dueDate, status) {
  if (status === "read") {
    return { label: "Прочитано", type: "completed" };
  }
  if (!dueDate) {
    return { label: "Срок не указан", type: "none" };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const due = new Date(dueDate + "T00:00:00");
  due.setHours(0, 0, 0, 0);

  const diffDays = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const daysAgo = Math.abs(diffDays);
    return { label: `Просрочено на ${daysAgo} дн.`, type: "overdue" };
  } else if (diffDays === 0) {
    return { label: "Дедлайн сегодня", type: "today" };
  } else if (diffDays === 1) {
    return { label: "Остался 1 день", type: "upcoming" };
  } else {
    return { label: `Осталось дней: ${diffDays}`, type: "normal" };
  }
}

function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return "0 Б";
  const k = 1024;
  const sizes = ["Б", "КБ", "МБ", "ГБ"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

// 5. Middleware
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(uploadDir));
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// 6. Маршруты приложения
// Главная страница: список книг с фильтрацией и статистикой
app.get("/", (req, res) => {
  const books = loadBooks();
  const currentStatus = req.query.status || "all";
  const searchQuery = (req.query.search || "").trim().toLowerCase();

  // Подсчёт статистики для бейджей фильтров
  const stats = {
    all: books.length,
    plan: books.filter((b) => b.status === "plan").length,
    reading: books.filter((b) => b.status === "reading").length,
    read: books.filter((b) => b.status === "read").length,
  };

  // Фильтрация по статусу
  let filtered = books;
  if (currentStatus !== "all") {
    filtered = filtered.filter((b) => b.status === currentStatus);
  }

  // Поиск по названию или автору
  if (searchQuery) {
    filtered = filtered.filter(
      (b) =>
        b.title.toLowerCase().includes(searchQuery) ||
        (b.author && b.author.toLowerCase().includes(searchQuery))
    );
  }
  // Сервер отдает клиенту готовую разметку
  res.render("index", {
    books: filtered,
    stats,
    currentStatus,
    searchQuery,
    formatDate,
    getDateStatus,
    formatFileSize,
  });
});

// Добавление новой книги через HTML-форму
app.post("/add-book", upload.single("file"), (req, res) => {
  const { title, author, description, status, dueDate } = req.body;

  if (!title || !title.trim()) {
    return res.redirect("/?error=notitle");
  }

  let fileData = null;
  if (req.file) {
    const isImage = req.file.mimetype.startsWith("image/");
    fileData = {
      filename: req.file.filename,
      originalName: decodeFilename(req.file.originalname),
      mimetype: req.file.mimetype,
      size: req.file.size,
      isImage: isImage,
    };
  }

  const books = loadBooks();
  const newBook = {
    id: Date.now().toString(),
    title: title.trim(),
    author: (author || "").trim(),
    description: (description || "").trim(),
    status: ["plan", "reading", "read"].includes(status) ? status : "plan",
    dueDate: dueDate || "",
    createdAt: new Date().toISOString(),
    file: fileData,
  };

  books.unshift(newBook);
  saveBooks(books);

  res.redirect(`/?status=${newBook.status}`);
});

// Быстрое изменение статуса книги через форму
app.post("/update-status", (req, res) => {
  const { id, newStatus, currentStatus } = req.body;
  const books = loadBooks();
  const book = books.find((b) => b.id === id);

  if (book && ["plan", "reading", "read"].includes(newStatus)) {
    book.status = newStatus;
    saveBooks(books);
  }

  const redirectStatus = currentStatus || "all";
  res.redirect(`/?status=${redirectStatus}`);
});

// Страница редактирования книги
app.get("/edit/:id", (req, res) => {
  const books = loadBooks();
  const book = books.find((b) => b.id === req.params.id);

  if (!book) {
    return res.redirect("/");
  }

  res.render("edit", {
    book,
    formatDate,
    formatFileSize,
  });
});

// Сохранение отредактированной книги через форму
app.post("/edit/:id", upload.single("file"), (req, res) => {
  const books = loadBooks();
  const bookIndex = books.findIndex((b) => b.id === req.params.id);

  if (bookIndex === -1) {
    return res.redirect("/");
  }

  const book = books[bookIndex];
  const { title, author, description, status, dueDate, removeFile } = req.body;

  book.title = (title || book.title).trim();
  book.author = (author || "").trim();
  book.description = (description || "").trim();
  if (["plan", "reading", "read"].includes(status)) {
    book.status = status;
  }
  book.dueDate = dueDate || "";

  // Удаление текущего файла, если запрошено
  if (removeFile === "true" && book.file) {
    const oldFilePath = path.join(uploadDir, book.file.filename);
    if (fs.existsSync(oldFilePath)) {
      try {
        fs.unlinkSync(oldFilePath);
      } catch (e) {
        console.error("Ошибка удаления старого файла:", e.message);
      }
    }
    book.file = null;
  }

  // Прикрепление нового файла
  if (req.file) {
    // Удаляем предыдущий файл, если был
    if (book.file) {
      const oldFilePath = path.join(uploadDir, book.file.filename);
      if (fs.existsSync(oldFilePath)) {
        try {
          fs.unlinkSync(oldFilePath);
        } catch (e) {
          console.error("Ошибка удаления заменяемого файла:", e.message);
        }
      }
    }

    const isImage = req.file.mimetype.startsWith("image/");
    book.file = {
      filename: req.file.filename,
      originalName: decodeFilename(req.file.originalname),
      mimetype: req.file.mimetype,
      size: req.file.size,
      isImage: isImage,
    };
  }

  saveBooks(books);
  res.redirect(`/?status=${book.status}`);
});

// Удаление книги и связанного с ней файла
app.post("/delete-book", (req, res) => {
  const { id, currentStatus } = req.body;
  let books = loadBooks();
  const bookToDelete = books.find((b) => b.id === id);

  if (bookToDelete) {
    if (bookToDelete.file && bookToDelete.file.filename) {
      const filePath = path.join(uploadDir, bookToDelete.file.filename);
      if (fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
        } catch (err) {
          console.error("Не удалось удалить файл:", err.message);
        }
      }
    }

    books = books.filter((b) => b.id !== id);
    saveBooks(books);
  }

  const redirectStatus = currentStatus || "all";
  res.redirect(`/?status=${redirectStatus}`);
});

app.get("/download/:id", (req, res) => {
  const books = loadBooks();
  const book = books.find((b) => b.id === req.params.id);

  if (!book || !book.file) {
    return res.status(404).send("Файл не найден");
  }

  const filePath = path.join(uploadDir, book.file.filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).send("Файл не найден на сервере");
  }

  res.download(filePath, book.file.originalName);
});

app.post("/delete-file/:id", (req, res) => {
  const books = loadBooks();
  const book = books.find((b) => b.id === req.params.id);

  if (book && book.file) {
    const filePath = path.join(uploadDir, book.file.filename);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (e) {
        console.error("Ошибка при удалении файла:", e.message);
      }
    }
    book.file = null;
    saveBooks(books);
  }

  res.redirect(req.headers.referer || "/");
});

// 7. Запуск сервера с автоматическим переключением на свободный порт
function startServer(port) {
  const server = app.listen(port);

  server.on("listening", () => {
    console.log(`>>> Сервер успешно запущен: http://localhost:${server.address().port}`);
  });

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.warn(`[Внимание] Порт ${port} занят. Пробуем порт ${port + 1}...`);
      startServer(port + 1);
    } else {
      console.error("Ошибка запуска сервера:", err);
    }
  });
}

const DEFAULT_PORT = parseInt(process.env.PORT, 10) || 3000;
startServer(DEFAULT_PORT);


