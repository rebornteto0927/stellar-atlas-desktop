"use strict";

// Stellar Atlas online node.
// No third-party packages: Node >= 18 only. Data is kept in ./data.

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");

const ROOT = __dirname;
const DATA_DIR = process.env.ATLAS_DATA_DIR
  ? path.resolve(process.env.ATLAS_DATA_DIR)
  : path.join(ROOT, "data");
const MEDIA_DIR = path.join(DATA_DIR, "media");
const DB_FILE = path.join(DATA_DIR, "db.json");
const LOCAL_GALLERY_FILE = path.join(DATA_DIR, "local-gallery.json");
const GALLERY_BACKUP_DIR = path.join(DATA_DIR, "backups");
const IMMERSIVE_EXE = path.join(ROOT, "immersive.exe");
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 8787);
const MAX_BODY = 80 * 1024 * 1024;
const MAX_PHOTOS = 25;
const MAX_PHOTO_BYTES = 7 * 1024 * 1024;
const MAX_ALBUM_TITLE = 60;
const MAX_PHOTO_TITLE = 80;
const VISIBILITIES = new Set(["private", "key", "public"]);
const KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const KEY_RE = /^NX[A-Z2-9]{12}$/;
const KEY_LABEL_RE = /^NX-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = 24;
const unlockAttempts = new Map();

fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.mkdirSync(GALLERY_BACKUP_DIR, { recursive: true });


function galleryPhotoCount(data) {
  if (!data || !Array.isArray(data.galaxies)) return 0;
  let count = 0;
  for (const galaxy of data.galaxies) {
    if (galaxy?.star?.photo) count += 1;
    for (const planet of galaxy?.planets || []) {
      if (planet?.photo) count += 1;
    }
  }
  return count;
}

function galleryLooksTruncated(data) {
  if (!data || !Array.isArray(data.galaxies)) return false;
  return galleryPhotoCount(data) === 0 &&
    data.galaxies.some((galaxy) =>
      Array.isArray(galaxy.planets) && galaxy.planets.length > 0 &&
      galaxy.planets.some((planet) => !planet?.photo)
    );
}

function backupGalleryData(data, prefix = "local-gallery") {
  try {
    const name = `${prefix}-${Date.now()}.json`;
    fs.writeFileSync(path.join(GALLERY_BACKUP_DIR, name), JSON.stringify(data), "utf8");
    const files = fs.readdirSync(GALLERY_BACKUP_DIR)
      .filter((entry) => entry.startsWith("local-gallery-") || entry.startsWith("rejected-gallery-"))
      .sort()
      .reverse();
    for (const old of files.slice(24)) {
      try { fs.unlinkSync(path.join(GALLERY_BACKUP_DIR, old)); } catch {}
    }
  } catch {}
}

function latestGalleryBackup() {
  const candidates = [];
  try {
    for (const entry of fs.readdirSync(DATA_DIR)) {
      if (entry.startsWith("local-gallery.json.backup") || entry.startsWith("local-gallery.json.bak")) {
        candidates.push(path.join(DATA_DIR, entry));
      }
    }
  } catch {}
  try {
    for (const entry of fs.readdirSync(GALLERY_BACKUP_DIR)) {
      if (entry.startsWith("local-gallery-")) candidates.push(path.join(GALLERY_BACKUP_DIR, entry));
    }
  } catch {}
  let best = null;
  for (const file of candidates) {
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile()) continue;
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      if (galleryPhotoCount(data) > 0 && (!best || stat.mtimeMs > best.mtimeMs)) {
        best = { mtimeMs: stat.mtimeMs, data };
      }
    } catch {}
  }
  return best ? best.data : null;
}

let db = loadDb();

function loadDb() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    if (parsed && Array.isArray(parsed.albums)) {
      for (const album of parsed.albums) {
        album.keys = Array.isArray(album.keys) ? album.keys : [];
        album.photos = Array.isArray(album.photos) ? album.photos : [];
      }
      return parsed;
    }
  } catch {
    // First run, or a damaged file. Keep a fresh database.
  }
  return { albums: [], createdAt: new Date().toISOString() };
}

function saveDb() {
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmp, DB_FILE);
}

function sha256(value) {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function hashEquals(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

function randomId(bytes = 7) {
  return crypto.randomBytes(bytes).toString("hex");
}

function cleanText(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function ownerHashFrom(req) {
  const token = req.headers["x-atlas-owner"];
  if (typeof token !== "string" || token.length < 24 || token.length > 180) {
    return null;
  }
  return sha256(token);
}

function owns(album, req) {
  const hash = ownerHashFrom(req);
  return Boolean(hash && hashEquals(album.ownerHash, hash));
}

function normalizeKey(value) {
  const compact = String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return KEY_RE.test(compact) ? compact : null;
}

function keyLabel(key) {
  return `NX-${key.slice(2, 6)}-${key.slice(6, 10)}-${key.slice(10, 14)}`;
}

function makeKey() {
  let body = "";
  for (let i = 0; i < 12; i += 1) {
    body += KEY_ALPHABET[crypto.randomInt(KEY_ALPHABET.length)];
  }
  return `NX${body}`;
}

function parseDataUrl(value) {
  if (typeof value !== "string") return null;
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(value);
  if (!match) return null;
  const mime = match[1];
  const base64 = match[2].replace(/\s+/g, "");
  let buffer;
  try {
    buffer = Buffer.from(base64, "base64");
  } catch {
    return null;
  }
  if (!buffer.length || buffer.length > MAX_PHOTO_BYTES) return null;
  const ext = mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "webp";
  return { mime, ext, buffer };
}

function publicPhoto(photo) {
  return {
    id: photo.id,
    title: photo.title,
    url: photo.url,
    width: photo.width,
    height: photo.height,
    typeLabel: photo.typeLabel,
    timestamp: photo.timestamp,
  };
}

function albumView(album) {
  return {
    id: album.id,
    title: album.title,
    visibility: album.visibility,
    createdAt: album.createdAt,
    updatedAt: album.updatedAt,
    photoCount: album.photos.length,
    photos: album.photos.map(publicPhoto),
  };
}

function keyMeta(key) {
  return {
    id: key.id,
    prefix: key.prefix,
    mode: key.mode,
    expiresAt: key.expiresAt,
    createdAt: key.createdAt,
    revoked: Boolean(key.revoked),
  };
}

function albumSummary(album) {
  return {
    id: album.id,
    title: album.title,
    visibility: album.visibility,
    createdAt: album.createdAt,
    updatedAt: album.updatedAt,
    photoCount: album.photos.length,
    coverUrl: album.photos[0]?.url || null,
    keys: album.keys.map(keyMeta),
  };
}

function findAlbum(id) {
  return db.albums.find((album) => album.id === id) || null;
}

function findKey(key) {
  const hash = sha256(key);
  for (const album of db.albums) {
    for (const record of album.keys) {
      if (record.revoked) continue;
      if (hashEquals(record.hash, hash)) return { album, record };
    }
  }
  return null;
}

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, X-Atlas-Owner, X-Requested-With"
  );
  res.setHeader("Access-Control-Max-Age", "600");
}

function json(res, status, object) {
  cors(res);
  const body = JSON.stringify(object);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function error(res, status, message) {
  json(res, status, { error: message });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error("上传内容过大"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readJson(req) {
  const raw = await readBody(req);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString("utf8"));
  } catch {
    throw Object.assign(new Error("JSON 格式错误"), { status: 400 });
  }
}

function rateLimited(ip) {
  const now = Date.now();
  const list = (unlockAttempts.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (list.length >= RATE_MAX) {
    unlockAttempts.set(ip, list);
    return true;
  }
  list.push(now);
  unlockAttempts.set(ip, list);
  return false;
}

function publicAlbums() {
  return db.albums.filter(
    (album) => album.visibility === "public" && album.photos.length > 0
  );
}

function mediaFilePath(name) {
  const safe = path.basename(name);
  if (safe !== name) return null;
  return path.join(MEDIA_DIR, safe);
}

function serveMedia(req, res, pathname) {
  const name = pathname.slice("/media/".length);
  const file = mediaFilePath(name);
  if (!file || !fs.existsSync(file)) {
    error(res, 404, "图片不存在");
    return;
  }
  cors(res);
  const type =
    name.endsWith(".png")
      ? "image/png"
      : name.endsWith(".webp")
        ? "image/webp"
        : "image/jpeg";
  const stat = fs.statSync(file);
  res.writeHead(200, {
    "Content-Type": type,
    "Content-Length": stat.size,
    "Cache-Control": "public, max-age=31536000, immutable",
  });
  fs.createReadStream(file).pipe(res);
}

function serveStatic(req, res, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  let decoded;
  try {
    decoded = decodeURIComponent(requested);
  } catch {
    error(res, 400, "路径无效");
    return;
  }
  // Never expose the owner/key database or the server source through static
  // file serving. Media goes through /media/ instead.
  if (
    decoded === "/server.js" ||
    decoded === "/data" ||
    decoded.startsWith("/data/") ||
    decoded === "/.git" ||
    decoded.startsWith("/.git/")
  ) {
    error(res, 404, "文件不存在");
    return;
  }
  const file = path.resolve(ROOT, `.${decoded}`);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    error(res, 404, "文件不存在");
    return;
  }
  const ext = path.extname(file).toLowerCase();
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".json": "application/json; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
  };
  const type = types[ext] || "application/octet-stream";
  const stat = fs.statSync(file);
  res.writeHead(200, {
    "Content-Type": type,
    "Content-Length": stat.size,
    "Cache-Control": ext === ".html" || ext === ".js" || ext === ".css" ? "no-store" : "public, max-age=3600",
  });
  fs.createReadStream(file).pipe(res);
}

async function handleApi(req, res, pathname) {
  const method = req.method || "GET";
  const ip = req.socket.remoteAddress || "local";

  if (method === "OPTIONS") {
    cors(res);
    res.writeHead(204);
    res.end();
    return;
  }

  if (pathname === "/api/health" && method === "GET") {
    json(res, 200, { ok: true, name: "stellar-atlas-online", time: Date.now() });
    return;
  }
  if (pathname === "/api/local-gallery" && method === "GET") {
    try {
      const raw = fs.readFileSync(LOCAL_GALLERY_FILE, "utf8");
      const data = JSON.parse(raw);
      if (galleryLooksTruncated(data)) {
        const recovered = latestGalleryBackup();
        if (recovered) {
          json(res, 200, { ok: true, recovered: true, data: recovered });
          return;
        }
      }
      json(res, 200, { ok: true, data });
    } catch {
      const recovered = latestGalleryBackup();
      json(res, 200, { ok: true, recovered: Boolean(recovered), data: recovered });
    }
    return;
  }

  if (pathname === "/api/local-gallery" && method === "POST") {
    const payload = await readJson(req);
    if (!payload || typeof payload.data !== "object" || payload.data === null) {
      error(res, 400, "本地星图数据格式错误");
      return;
    }
    const tmp = `${LOCAL_GALLERY_FILE}.${process.pid}.tmp`;
    const previous = fs.existsSync(LOCAL_GALLERY_FILE)
      ? fs.readFileSync(LOCAL_GALLERY_FILE)
      : null;
    let previousData = null;
    try { previousData = previous ? JSON.parse(previous.toString("utf8")) : null; } catch {}
    // Never let a transient in-memory state with zero photos replace a valid
    // gallery. This was the cause of the repeated "gallery disappeared" saves.
    if (previousData && galleryPhotoCount(previousData) > 0 && galleryPhotoCount(payload.data) === 0) {
      backupGalleryData(payload.data, "rejected-gallery");
      error(res, 409, "本地星图照片状态为空，已阻止覆盖上一份有效相册");
      return;
    }
    try {
      if (previousData) backupGalleryData(previousData);
      fs.writeFileSync(tmp, JSON.stringify(payload.data), "utf8");
      fs.renameSync(tmp, LOCAL_GALLERY_FILE);
      if (previous) fs.writeFileSync(`${LOCAL_GALLERY_FILE}.bak`, previous);
      json(res, 200, { ok: true, savedAt: Date.now() });
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch {}
      error(res, 500, "本地星图保存失败");
    }
    return;
  }


  if (pathname === "/api/immersive" && method === "POST") {
    try {
      const body = await readJson(req);
      const on = Boolean(body && body.on);
      execFile(
        IMMERSIVE_EXE,
        [on ? "/on" : "/off"],
        { windowsHide: true, timeout: 10000 },
        (err) => {
          if (err) {
            error(res, 500, "全屏切换失败");
          } else {
            json(res, 200, { ok: true, immersive: on });
          }
        }
      );
    } catch {
      error(res, 500, "全屏切换失败");
    }
    return;
  }

  if (pathname === "/api/stats" && method === "GET") {
    json(res, 200, {
      publicAlbums: publicAlbums().length,
      totalAlbums: db.albums.length,
    });
    return;
  }

  if (pathname === "/api/public/random" && method === "GET") {
    const list = publicAlbums();
    if (!list.length) {
      error(res, 404, "还没有公开相册");
      return;
    }
    const album = list[crypto.randomInt(list.length)];
    json(res, 200, { album: albumView(album) });
    return;
  }

  if (pathname === "/api/mine" && method === "GET") {
    const ownerHash = ownerHashFrom(req);
    if (!ownerHash) {
      error(res, 401, "缺少发布者身份");
      return;
    }
    const list = db.albums
      .filter((album) => hashEquals(album.ownerHash, ownerHash))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    json(res, 200, { albums: list.map(albumSummary) });
    return;
  }

  if (pathname === "/api/albums" && method === "POST") {
    const ownerHash = ownerHashFrom(req);
    if (!ownerHash) {
      error(res, 401, "缺少发布者身份");
      return;
    }
    const body = await readJson(req);
    const title = cleanText(body.title, MAX_ALBUM_TITLE) || "未命名星屿";
    const visibility = VISIBILITIES.has(body.visibility) ? body.visibility : "private";
    const photos = Array.isArray(body.photos) ? body.photos : [];
    if (!photos.length) {
      error(res, 400, "相册没有照片");
      return;
    }
    if (photos.length > MAX_PHOTOS) {
      error(res, 400, `每个相册最多 ${MAX_PHOTOS} 张照片`);
      return;
    }
    const albumId = randomId(7);
    const saved = [];
    try {
      for (let i = 0; i < photos.length; i += 1) {
        const parsed = parseDataUrl(photos[i]?.dataUrl);
        if (!parsed) {
          throw Object.assign(new Error(`第 ${i + 1} 张照片格式不支持或过大`), {
            status: 400,
          });
        }
        const filename = `${albumId}-${String(i + 1).padStart(2, "0")}.${parsed.ext}`;
        fs.writeFileSync(path.join(MEDIA_DIR, filename), parsed.buffer);
        saved.push(filename);
        const width = Math.max(1, Math.min(20000, Number(photos[i].width) || 1));
        const height = Math.max(1, Math.min(20000, Number(photos[i].height) || 1));
        const timestamp = Number(photos[i].timestamp);
        saved[saved.length - 1] = {
          filename,
          photo: {
            id: randomId(5),
            title: cleanText(photos[i].title, MAX_PHOTO_TITLE) || `照片 ${i + 1}`,
            url: `/media/${filename}`,
            width,
            height,
            typeLabel: cleanText(photos[i].typeLabel, 12) || "PHOTO",
            timestamp: Number.isFinite(timestamp) ? timestamp : null,
          },
        };
      }
      const now = new Date().toISOString();
      const album = {
        id: albumId,
        ownerHash,
        title,
        visibility,
        createdAt: now,
        updatedAt: now,
        photos: saved.map((item) => item.photo),
        keys: [],
      };
      db.albums.push(album);
      saveDb();
      json(res, 201, { album: albumView(album) });
    } catch (err) {
      for (const item of saved) {
        try {
          fs.unlinkSync(path.join(MEDIA_DIR, typeof item === "string" ? item : item.filename));
        } catch {
          // Best effort cleanup.
        }
      }
      throw err;
    }
    return;
  }

  const keyRoute = /^\/api\/albums\/([a-f0-9]{8,32})\/keys(?:\/([a-f0-9]{8,32}))?$/.exec(pathname);
  if (keyRoute) {
    const album = findAlbum(keyRoute[1]);
    if (!album) {
      error(res, 404, "相册不存在");
      return;
    }
    if (!owns(album, req)) {
      error(res, 403, "只有发布者可以管理密钥");
      return;
    }
    const keyId = keyRoute[2];
    if (method === "GET" && !keyId) {
      json(res, 200, { keys: album.keys.map(keyMeta) });
      return;
    }
    if (method === "POST" && !keyId) {
      const body = await readJson(req);
      const mode = body.mode === "permanent" ? "permanent" : "timed";
      let expiresAt = null;
      if (mode === "timed") {
        const hours = Math.max(1, Math.min(24 * 365, Number(body.hours) || 24));
        expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();
      }
      let key;
      do {
        key = makeKey();
      } while (findKey(key));
      const record = {
        id: randomId(5),
        hash: sha256(key),
        prefix: keyLabel(key).slice(0, 10) + "…",
        mode,
        expiresAt,
        createdAt: new Date().toISOString(),
        revoked: false,
      };
      album.keys.push(record);
      album.updatedAt = new Date().toISOString();
      saveDb();
      json(res, 201, { key: keyLabel(key), keyInfo: keyMeta(record) });
      return;
    }
    if (method === "DELETE" && keyId) {
      const record = album.keys.find((item) => item.id === keyId);
      if (!record) {
        error(res, 404, "密钥不存在");
        return;
      }
      record.revoked = true;
      record.revokedAt = new Date().toISOString();
      album.updatedAt = record.revokedAt;
      saveDb();
      json(res, 200, { ok: true, keys: album.keys.map(keyMeta) });
      return;
    }
    error(res, 405, "不支持的操作");
    return;
  }

  const albumRoute = /^\/api\/albums\/([a-f0-9]{8,32})$/.exec(pathname);
  if (albumRoute) {
    const album = findAlbum(albumRoute[1]);
    if (!album) {
      error(res, 404, "相册不存在");
      return;
    }
    if (method === "GET") {
      if (!owns(album, req) && album.visibility !== "public") {
        error(res, 403, "需要使用相册密钥进入");
        return;
      }
      json(res, 200, { album: albumView(album) });
      return;
    }
    if (method === "PATCH") {
      if (!owns(album, req)) {
        error(res, 403, "只有发布者可以修改");
        return;
      }
      const body = await readJson(req);
      if (body.title !== undefined) {
        album.title = cleanText(body.title, MAX_ALBUM_TITLE) || album.title;
      }
      if (body.visibility !== undefined) {
        if (!VISIBILITIES.has(body.visibility)) {
          error(res, 400, "可见性无效");
          return;
        }
        album.visibility = body.visibility;
      }
      album.updatedAt = new Date().toISOString();
      saveDb();
      json(res, 200, { album: albumView(album) });
      return;
    }
    if (method === "DELETE") {
      if (!owns(album, req)) {
        error(res, 403, "只有发布者可以删除");
        return;
      }
      for (const photo of album.photos) {
        try {
          fs.unlinkSync(path.join(MEDIA_DIR, path.basename(photo.url)));
        } catch {
          // Best effort.
        }
      }
      db.albums = db.albums.filter((item) => item.id !== album.id);
      saveDb();
      json(res, 200, { ok: true });
      return;
    }
    error(res, 405, "不支持的操作");
    return;
  }

  if (pathname === "/api/unlock" && method === "POST") {
    if (rateLimited(ip)) {
      error(res, 429, "尝试太频繁，请稍后再试");
      return;
    }
    const body = await readJson(req);
    const key = normalizeKey(body.key);
    if (!key) {
      error(res, 400, "密钥格式不正确");
      return;
    }
    const found = findKey(key);
    if (!found) {
      error(res, 404, "密钥不存在或已被撤销");
      return;
    }
    if (found.record.expiresAt && Date.parse(found.record.expiresAt) <= Date.now()) {
      error(res, 410, "这个限时密钥已经过期");
      return;
    }
    if (!found.album.photos.length) {
      error(res, 404, "相册没有可用照片");
      return;
    }
    json(res, 200, {
      album: albumView(found.album),
      key: {
        mode: found.record.mode,
        expiresAt: found.record.expiresAt,
      },
    });
    return;
  }

  error(res, 404, "接口不存在");
}

const server = http.createServer(async (req, res) => {
  let pathname;
  try {
    pathname = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`).pathname;
  } catch {
    error(res, 400, "请求无效");
    return;
  }

  try {
    if (pathname.startsWith("/api/")) {
      await handleApi(req, res, pathname);
    } else if (pathname.startsWith("/media/")) {
      if (req.method === "GET") serveMedia(req, res, pathname);
      else error(res, 405, "不支持的操作");
    } else if (req.method === "GET" || req.method === "HEAD") {
      serveStatic(req, res, pathname);
    } else {
      error(res, 405, "不支持的操作");
    }
  } catch (err) {
    const status = err && Number.isInteger(err.status) ? err.status : 500;
    if (status >= 500) console.error(err);
    if (!res.headersSent) error(res, status, err?.message || "服务器错误");
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Stellar Atlas online node`);
  console.log(`  http://${HOST}:${PORT}/`);
  console.log(`  data: ${DATA_DIR}`);
  console.log(`  public albums: ${publicAlbums().length}`);
});
