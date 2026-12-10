(() => {
  "use strict";

  const TAU = Math.PI * 2;
  const MAX_PHOTOS = 48;
  const MAX_PLANETS = 24;
  const MAX_GALAXIES = 12;
  const PHOTO_EDGE = 1800;
  const THUMB_EDGE = 480;
  const PLANET_TEXTURE_EDGE = 384;
  const STAR_COVER_EDGE = 1600;
  const STAR_SPHERE_EDGE = 1200;
  const FOV = (61 * Math.PI) / 180;
  const GALAXY_GAP = 3600;
  const MIN_PLANET_RADIUS = 335;
  const MAX_PLANET_RADIUS = 880;

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (edge0, edge1, x) => {
    const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const damp = (current, target, lambda, dt) =>
    lerp(current, target, 1 - Math.exp(-lambda * dt));
  const distance3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const pad2 = (n) => String(n).padStart(2, "0");
  const pad3 = (n) => String(n).padStart(3, "0");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let uidCounter = 1;
  const nextId = () => uidCounter++;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function random() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeCanvas(width, height) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(width));
    c.height = Math.max(1, Math.round(height));
    return c;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function rgbToHue(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const d = max - min;
    if (d < 0.0001) return 212;
    let h;
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    return h < 0 ? h + 360 : h;
  }

  function prettyTitle(name) {
    const base = String(name || "")
      .replace(/\.[^.]+$/, "")
      .replace(/[_-]+/g, " ")
      .trim();
    return (base || "未命名星球").slice(0, 46);
  }

  function formatTimestamp(timestamp) {
    if (!timestamp) return "";
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return "";
    return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(
      date.getDate()
    )} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  function toDateTimeInput(timestamp) {
    const date = timestamp ? new Date(timestamp) : new Date();
    if (Number.isNaN(date.getTime())) return "";
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }

  function parseDateTimeInput(value) {
    if (!value) return null;
    const timestamp = new Date(value).getTime();
    return Number.isFinite(timestamp) ? timestamp : null;
  }

  // ---------------------------------------------------------------------------
  // DOM
  // ---------------------------------------------------------------------------

  const dom = {
    canvas: document.getElementById("space"),
    spaceBackdrop: document.getElementById("spaceBackdrop"),
    spaceGl: document.getElementById("spaceGl"),
    caption: document.getElementById("caption"),
    capNo: document.getElementById("capNo"),
    capStatus: document.getElementById("capStatus"),
    capTitle: document.getElementById("capTitle"),
    capTime: document.getElementById("capTime"),
    capMoon: document.getElementById("capMoon"),
    capMeta: document.getElementById("capMeta"),
    capBar: document.getElementById("capBar"),
    capCounter: document.getElementById("capCounter"),
    prevBtn: document.getElementById("prevBtn"),
    nextBtn: document.getElementById("nextBtn"),
    capEdit: document.getElementById("capEdit"),
    capBack: document.getElementById("capBack"),
    moonNote: document.getElementById("moonNote"),
    moonNoteTitle: document.getElementById("moonNoteTitle"),
    moonNoteMeta: document.getElementById("moonNoteMeta"),
    moonNoteText: document.getElementById("moonNoteText"),
    moonNoteClose: document.getElementById("moonNoteClose"),
    autoBtn: document.getElementById("autoBtn"),
    infoBtn: document.getElementById("infoBtn"),
    onlineBtn: document.getElementById("onlineBtn"),
    onlineDot: document.getElementById("onlineDot"),
    indexBtn: document.getElementById("indexBtn"),
    addBtn: document.getElementById("addBtn"),
    countBadge: document.getElementById("countBadge"),
    sceneStatus: document.getElementById("sceneStatus"),
    zoomIn: document.getElementById("zoomIn"),
    zoomOut: document.getElementById("zoomOut"),
    zoomLevel: document.getElementById("zoomLevel"),
    recenter: document.getElementById("recenter"),
    indexPanel: document.getElementById("indexPanel"),
    indexBody: document.getElementById("indexBody"),
    indexCount: document.getElementById("indexCount"),
    indexAdd: document.getElementById("indexAdd"),
    newGalaxyBtn: document.getElementById("newGalaxyBtn"),
    closeIndex: document.getElementById("closeIndex"),
    clearAll: document.getElementById("clearAll"),
    loading: document.getElementById("loading"),
    loadingText: document.getElementById("loadingText"),
    loadingBar: document.getElementById("loadingBar"),
    toast: document.getElementById("toast"),
    fileInput: document.getElementById("fileInput"),
    replaceInput: document.getElementById("replaceInput"),
    editPanel: document.getElementById("editPanel"),
    editForm: document.getElementById("editForm"),
    editTitle: document.getElementById("editTitle"),
    editName: document.getElementById("editName"),
    editNameLabel: document.getElementById("editNameLabel"),
    editGalaxyName: document.getElementById("editGalaxyName"),
    galaxyNameField: document.getElementById("galaxyNameField"),
    editTime: document.getElementById("editTime"),
    editMoon: document.getElementById("editMoon"),
    moonField: document.getElementById("moonField"),
    editNote: document.getElementById("editNote"),
    closeEdit: document.getElementById("closeEdit"),
    saveEditBtn: document.getElementById("saveEditBtn"),
    replacePhotoBtn: document.getElementById("replacePhotoBtn"),
    deletePhotoBtn: document.getElementById("deletePhotoBtn"),
    remoteBar: document.getElementById("remoteBar"),
    remoteTitle: document.getElementById("remoteTitle"),
    remoteMeta: document.getElementById("remoteMeta"),
    leaveRemote: document.getElementById("leaveRemote"),
    onlinePanel: document.getElementById("onlinePanel"),
    onlineCanvas: document.getElementById("onlineCanvas"),
    onlineStatus: document.getElementById("onlineStatus"),
    onlineStats: document.getElementById("onlineStats"),
    closeOnline: document.getElementById("closeOnline"),
    onlineTabs: Array.from(document.querySelectorAll("[data-online-tab]")),
    onlineViews: Array.from(document.querySelectorAll(".online-view")),
    onlineExplore: document.getElementById("onlineExplore"),
    onlinePublish: document.getElementById("onlinePublish"),
    onlineMine: document.getElementById("onlineMine"),
    randomAlbumBtn: document.getElementById("randomAlbumBtn"),
    onlineHud: document.getElementById("onlineHud"),
    onlineExitBtn: document.getElementById("onlineExitBtn"),
    onlineKeyBtn: document.getElementById("onlineKeyBtn"),
    keyForm: document.getElementById("keyForm"),
    closeQuickKey: document.getElementById("closeQuickKey"),
    keyInput: document.getElementById("keyInput"),
    keyNote: document.getElementById("keyNote"),
    unlockKeyBtn: document.getElementById("unlockKeyBtn"),
    publishTitle: document.getElementById("publishTitle"),
    publishIntro: document.getElementById("publishIntro"),
    publishMeta: document.getElementById("publishMeta"),
    publishBtn: document.getElementById("publishBtn"),
    publishStatus: document.getElementById("publishStatus"),
    publishVisibility: Array.from(
      document.querySelectorAll('input[name="publishVisibility"]')
    ),
    serverUrlInput: document.getElementById("serverUrlInput"),
    saveServerUrl: document.getElementById("saveServerUrl"),
    serverUrlNote: document.getElementById("serverUrlNote"),
    mineList: document.getElementById("mineList"),
    mineStatus: document.getElementById("mineStatus"),
    refreshMine: document.getElementById("refreshMine"),
    keyResult: document.getElementById("keyResult"),
    keyResultTitle: document.getElementById("keyResultTitle"),
    keyValue: document.getElementById("keyValue"),
    keyResultMeta: document.getElementById("keyResultMeta"),
    copyKey: document.getElementById("copyKey"),
    closeKeyResult: document.getElementById("closeKeyResult"),
    warp: document.getElementById("warp"),
    warpField: document.getElementById("warpField"),
    warpCanvas: document.getElementById("warpCanvas"),
    blackholeMap: document.getElementById("blackholeMap"),
    blackholeDisplace: document.getElementById("blackholeDisplace"),
    warpTitle: document.getElementById("warpTitle"),
    warpSub: document.getElementById("warpSub"),
    cursorAura: document.getElementById("cursorAura"),
  };

  const canvas = dom.canvas;
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;
  const backdropCanvas = dom.spaceBackdrop;
  const bctx = backdropCanvas?.getContext("2d", { alpha: true }) || null;
  const starGlCanvas = dom.spaceGl;

  // ---------------------------------------------------------------------------
  // View, camera, state
  // ---------------------------------------------------------------------------

  const view = {
    w: window.innerWidth,
    h: window.innerHeight,
    dpr: 1,
    qualityScale: 1,
    focal: 900,
  };

  const frame = {
    cx: view.w / 2,
    cy: view.h / 2,
  };

  const cam = {
    yaw: 0.62,
    pitch: 0.27,
    dist: 2000,
    yawT: 0.62,
    pitchT: 0.27,
    distT: 1800,
    target: { x: 0, y: 0, z: 0 },
    targetT: { x: 0, y: 0, z: 0 },
    entrance: null,
    velYaw: 0,
    velPitch: 0,
    dragging: false,
    autoHoldUntil: 0,
  };

  const state = {
    galaxies: [],
    activeGalaxy: null,
    viewMode: "overview",
    userZoomed: false,
    zoomLockUntil: 0,
    selected: null,
    selectedReveal: 0,
    centeredPlanet: null,
    centeredFromOverview: false,
    hover: null,
    showInfo: readInfoPreference(),
    editOpen: false,
    editBody: null,
    pendingReplaceBody: null,
    moonNotePlanet: null,
    moonHoverPlanet: null,
    auto: true,
    dragging: false,
    sparks: [],
    last: performance.now(),
    now: 0,
    pointer: { x: 0, y: 0, inside: false },
    loading: false,
    indexOpen: false,
    lastUiPct: -1,
    galaxySerial: 0,
    selectedCardBounds: null,
    lastMoveAt: 0,
    remoteSession: null,
    planetLabelSides: new Map(),
    galaxyLabelSides: new Map(),
    galaxyLabelEls: new Map(),
    planetLabelEls: new Map(),
  };

  let starField = null;
  let glowCache = new Map();
  let flareCache = new Map();
  let editDeleteArmed = false;
  let editDeleteTimer = 0;

  const cursorFx = {
    key: null,
    flashTimer: 0,
  };

  function positionCursorAura(x, y) {
    if (!dom.cursorAura) return;
    dom.cursorAura.style.setProperty("--cursor-x", `${x}px`);
    dom.cursorAura.style.setProperty("--cursor-y", `${y}px`);
  }

  function hideCursorAura() {
    if (!dom.cursorAura) return;
    cursorFx.key = null;
    window.clearTimeout(cursorFx.flashTimer);
    dom.cursorAura.classList.remove("is-visible", "is-flaring");
  }

  function setCursorAura(active, key, x, y) {
    if (!dom.cursorAura) return;
    if (Number.isFinite(x) && Number.isFinite(y)) positionCursorAura(x, y);
    const finePointer = window.matchMedia("(pointer: fine)").matches &&
      window.matchMedia("(hover: hover)").matches;
    if (!active || !key || !finePointer) {
      hideCursorAura();
      return;
    }
    dom.cursorAura.classList.add("is-visible");
    if (cursorFx.key === key) return;
    cursorFx.key = key;
    window.clearTimeout(cursorFx.flashTimer);
    dom.cursorAura.classList.remove("is-flaring");
    // Force a style flush so the expanding ring restarts on every new star.
    void dom.cursorAura.offsetWidth;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      dom.cursorAura.classList.add("is-flaring");
    }
    cursorFx.flashTimer = window.setTimeout(() => {
      dom.cursorAura.classList.remove("is-flaring");
    }, 560);
  }

  document.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType === "touch") {
        hideCursorAura();
        return;
      }
      positionCursorAura(event.clientX, event.clientY);
    },
    { passive: true }
  );
  document.addEventListener("pointerleave", hideCursorAura);
  window.addEventListener("blur", hideCursorAura);

  function normalizeOnlineApiBase(value) {
    const base = String(value || "").trim();
    if (!base) return "";
    if (!/^https?:\/\//i.test(base)) return "";
    try {
      return new URL(base).origin;
    } catch {
      return "";
    }
  }

  function resolveOnlineApiBase() {
    let base = "";
    try {
      base = window.localStorage.getItem("stellarAtlas.onlineApiBase") || "";
    } catch {
      // Storage can be unavailable.
    }
    base = normalizeOnlineApiBase(base);
    if (!base) {
      try {
        const fromQuery = new URLSearchParams(location.search).get("api");
        if (fromQuery) base = normalizeOnlineApiBase(fromQuery);
      } catch {
        // Ignore malformed query strings.
      }
    }
    if (!base && typeof window.STELLAR_ATLAS_API_BASE === "string") {
      base = normalizeOnlineApiBase(window.STELLAR_ATLAS_API_BASE);
    }
    if (!base) {
      base = location.protocol === "file:" ? "http://127.0.0.1:8787" : "";
    }
    return base.replace(/\/+$/, "");
  }

  const perf = {
    frames: 0,
    elapsed: 0,
    lastChange: 0,
  };

  const online = {
    apiBase: resolveOnlineApiBase(),
    owner: null,
    open: false,
    tab: "explore",
    busy: false,
    reachable: false,
    stars: null,
    backgroundStars: null,
    starHits: [],
    pointer: { x: 0.5, y: 0.5 },
    raf: 0,
    canvasW: 0,
    canvasH: 0,
    warpRaf: 0,
    warpSnapshot: null,
    warp3d: null,
    warpStart: 0,
    warpLens: {
      active: false,
      start: 0,
      pullAt: 0,
      revealAt: 0,
      raf: 0,
      postRaf: 0,
      postStart: 0,
    },
    warpLockAt: 0,
    warpTargetReady: false,
    keyHold: "",
    hint: true,
    immersive: false,
    hud: false,
    dragging: false,
    drag: null,
    camera: {
      yaw: 0,
      pitch: 0.03,
      focal: 1000,
      velYaw: 0,
      velPitch: 0,
      prevYaw: 0,
      prevPitch: 0.03,
    },
    lastFrame: 0,
  };

  function readInfoPreference() {
    try {
      const stored = window.localStorage.getItem("stellarAtlas.showPlanetInfo");
      return stored === null ? true : stored === "1";
    } catch (error) {
      return true;
    }
  }

  function persistInfoPreference(value) {
    try {
      window.localStorage.setItem(
        "stellarAtlas.showPlanetInfo",
        value ? "1" : "0"
      );
    } catch (error) {
      // Storage can be unavailable in private or embedded contexts.
    }
  }
  const CANVAS_DISPLAY =
    '"Bodoni 72", Didot, "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif';
  const CANVAS_UI =
    '"Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

  // ---------------------------------------------------------------------------
  // Geometry and camera
  // ---------------------------------------------------------------------------

  function systemViewDistance(galaxy) {
    const extent = Math.max(290, (galaxy?.maxOrbit || 0) + 165);
    const minDim = Math.min(view.w, view.h);
    const fraction = view.w > 900 ? 0.43 : 0.48;
    return clamp((extent * view.focal) / (minDim * fraction), 1550, 12000);
  }

  function overviewCenter() {
    if (!state.galaxies.length) return { x: 0, y: 0, z: 0 };
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (const galaxy of state.galaxies) {
      minX = Math.min(minX, galaxy.center.x);
      minY = Math.min(minY, galaxy.center.y);
      minZ = Math.min(minZ, galaxy.center.z);
      maxX = Math.max(maxX, galaxy.center.x);
      maxY = Math.max(maxY, galaxy.center.y);
      maxZ = Math.max(maxZ, galaxy.center.z);
    }
    return {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      z: (minZ + maxZ) / 2,
    };
  }

  function overviewExtent() {
    if (!state.galaxies.length) return 280;
    const center = overviewCenter();
    let extent = 280;
    for (const galaxy of state.galaxies) {
      const systemExtent = Math.max(250, (galaxy.maxOrbit || 0) + 120);
      extent = Math.max(
        extent,
        distance3(center, galaxy.center) + systemExtent
      );
    }
    return extent * 1.08;
  }

  function overviewDistance() {
    const minDim = Math.min(view.w, view.h);
    const fraction = view.w > 900 ? 0.37 : 0.43;
    return clamp(
      (overviewExtent() * view.focal) / (minDim * fraction),
      1650,
      45000
    );
  }

  function contentSize() {
    const doc = document.documentElement;
    const w = Math.max(
      320,
      Number(doc?.clientWidth) || window.innerWidth || 0
    );
    const h = Math.max(
      320,
      Number(doc?.clientHeight) || window.innerHeight || 0
    );
    return { w, h };
  }

  function focusLayout() {
    const wide = view.w > 900;
    if (!wide) {
      return {
        cx: view.w * 0.5,
        cy: view.h * 0.4,
        availW: view.w * 0.86,
        availH: view.h * 0.56,
      };
    }
    const captionLeft = view.w > 1080 ? 48 : 24;
    const captionRight = captionLeft + 356;
    const leftBound = captionRight + 26;
    const rightBound = view.w - 26;
    return {
      cx: (leftBound + rightBound) / 2,
      cy: view.h * 0.47,
      availW: Math.max(300, (rightBound - leftBound) * 0.95),
      availH: view.h * 0.74,
    };
  }

  function fitDistance(photo) {
    const layout = focusLayout();
    return Math.max(
      90,
      (photo.worldW * view.focal) / layout.availW,
      (photo.worldH * view.focal) / layout.availH
    );
  }

  function cameraBasis() {
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    const dir = {
      x: cp * Math.sin(cam.yaw),
      y: sp,
      z: cp * Math.cos(cam.yaw),
    };
    const pos = {
      x: cam.target.x + dir.x * cam.dist,
      y: cam.target.y + dir.y * cam.dist,
      z: cam.target.z + dir.z * cam.dist,
    };
    const forward = { x: -dir.x, y: -dir.y, z: -dir.z };
    let right = { x: -forward.z, y: 0, z: forward.x };
    const rightLen = Math.hypot(right.x, right.y, right.z) || 1;
    right = { x: right.x / rightLen, y: 0, z: right.z / rightLen };
    const up = {
      x: right.y * forward.z - right.z * forward.y,
      y: right.z * forward.x - right.x * forward.z,
      z: right.x * forward.y - right.y * forward.x,
    };
    return { pos, forward, right, up };
  }

  function projectPoint(point, basis = null) {
    const b = basis || cameraBasis();
    const rx = point.x - b.pos.x;
    const ry = point.y - b.pos.y;
    const rz = point.z - b.pos.z;
    const z = rx * b.forward.x + ry * b.forward.y + rz * b.forward.z;
    if (z <= 2) return null;
    const scale = view.focal / z;
    return {
      x: frame.cx + (rx * b.right.x + ry * b.right.y + rz * b.right.z) * scale,
      y: frame.cy - (rx * b.up.x + ry * b.up.y + rz * b.up.z) * scale,
      z,
      scale,
    };
  }

  function cameraRay(screenX, screenY) {
    const b = cameraBasis();
    const nx = (screenX - frame.cx) / view.focal;
    const ny = -(screenY - frame.cy) / view.focal;
    let dx = b.forward.x + b.right.x * nx + b.up.x * ny;
    let dy = b.forward.y + b.right.y * nx + b.up.y * ny;
    let dz = b.forward.z + b.right.z * nx + b.up.z * ny;
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len;
    dy /= len;
    dz /= len;
    return {
      origin: b.pos,
      direction: { x: dx, y: dy, z: dz },
      forward: b.forward,
    };
  }

  function zoomBounds(body = state.selected) {
    if (body) {
      const photo = body.type === "planet" ? body : body.photo;
      if (photo) {
        const fit = fitDistance(photo);
        // Keep the same long zoom envelope in the selected-photo state as in
        // the galaxy view: the fitted photo can still be pushed in for detail
        // and pulled back much further before it becomes a small card.
        return { min: fit * 0.4, max: fit * 12 };
      }
    }
    if (state.viewMode === "overview") {
      const base = overviewDistance();
      return { min: base * 0.34, max: base * 4.6 };
    }
    const galaxy = state.activeGalaxy;
    const base = systemViewDistance(galaxy);
    const minDim = Math.min(view.w, view.h);
    const starRadius = galaxy?.star?.worldRadius ?? 78;
    // Stop just short of the point where the circular cover would fill more
    // than roughly 87% of the shorter screen edge.
    const coverFit =
      (starRadius * 0.84 * view.focal) / (minDim * 0.4);
    return {
      min: Math.max(80, coverFit * 0.92),
      max: base * 15,
    };
  }

  function planetSceneVisibility(galaxy) {
    if (state.viewMode === "galaxy") {
      const z = cam.dist / Math.max(1, systemViewDistance(galaxy));
      return (
        clamp((z - 0.16) / 0.16, 0, 1) *
        clamp((7.5 - z) / 1.5, 0, 1)
      );
    }
    if (state.viewMode === "overview") {
      const z = cam.dist / Math.max(1, overviewDistance());
      return clamp((3.8 - z) / 1.0, 0, 1);
    }
    return 1;
  }

  function orbitVector(planet, angle) {
    const node = planet.node;
    const inc = planet.inclination;
    const cn = Math.cos(node);
    const sn = Math.sin(node);
    const ci = Math.cos(inc);
    const si = Math.sin(inc);
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const ux = cn;
    const uz = sn;
    const vx = -sn * ci;
    const vy = si;
    const vz = cn * ci;
    return {
      x: ux * cosA + vx * sinA,
      y: vy * sinA,
      z: uz * cosA + vz * sinA,
    };
  }

  function orbitPosition(planet, angle = planet.angle) {
    const v = orbitVector(planet, angle);
    return {
      x: planet.galaxy.center.x + v.x * planet.orbitR,
      y: planet.galaxy.center.y + v.y * planet.orbitR,
      z: planet.galaxy.center.z + v.z * planet.orbitR,
    };
  }

  // ---------------------------------------------------------------------------
  // Sprites and textures
  // ---------------------------------------------------------------------------

  function glowSpriteFor(hue) {
    const key = Math.round(hue / 10) * 10;
    if (!glowCache.has(key)) {
      const c = makeCanvas(160, 160);
      const x = c.getContext("2d");
      const g = x.createRadialGradient(80, 80, 0, 80, 80, 80);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.07, "rgba(255,255,255,0.97)");
      g.addColorStop(0.17, `hsla(${key},98%,86%,0.78)`);
      g.addColorStop(0.34, `hsla(${key},94%,72%,0.28)`);
      g.addColorStop(0.62, `hsla(${key},90%,62%,0.065)`);
      g.addColorStop(1, `hsla(${key},90%,58%,0)`);
      x.fillStyle = g;
      x.fillRect(0, 0, 160, 160);
      glowCache.set(key, c);
    }
    return glowCache.get(key);
  }

  function getGlowSprite(hue) {
    return glowSpriteFor(hue);
  }

  function getFlareSprite(hue) {
    const key = Math.round(hue / 15) * 15;
    if (!flareCache.has(key)) {
      const size = 256;
      const c = makeCanvas(size, size);
      const x = c.getContext("2d");
      x.translate(size / 2, size / 2);
      x.globalCompositeOperation = "lighter";
      const horizontal = x.createLinearGradient(-size / 2, 0, size / 2, 0);
      horizontal.addColorStop(0, "rgba(255,255,255,0)");
      horizontal.addColorStop(0.22, `hsla(${key},98%,80%,0.025)`);
      horizontal.addColorStop(0.45, `hsla(${key},98%,84%,0.28)`);
      horizontal.addColorStop(0.5, "rgba(255,255,255,0.9)");
      horizontal.addColorStop(0.55, `hsla(${key},98%,84%,0.28)`);
      horizontal.addColorStop(0.78, `hsla(${key},98%,80%,0.025)`);
      horizontal.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = horizontal;
      x.fillRect(-size / 2, -0.8, size, 1.6);
      const vertical = x.createLinearGradient(0, -size / 2, 0, size / 2);
      vertical.addColorStop(0, "rgba(255,255,255,0)");
      vertical.addColorStop(0.24, `hsla(${key},98%,84%,0.02)`);
      vertical.addColorStop(0.46, `hsla(${key},98%,84%,0.24)`);
      vertical.addColorStop(0.5, "rgba(255,255,255,0.78)");
      vertical.addColorStop(0.54, `hsla(${key},98%,84%,0.24)`);
      vertical.addColorStop(0.76, `hsla(${key},98%,84%,0.02)`);
      vertical.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = vertical;
      x.fillRect(-0.7, -size / 2, 1.4, size);
      x.fillStyle = "rgba(255,255,255,0.9)";
      x.beginPath();
      x.arc(0, 0, 1.6, 0, TAU);
      x.fill();
      x.globalCompositeOperation = "source-over";
      flareCache.set(key, c);
    }
    return flareCache.get(key);
  }

  function coverTextureSize(image) {
    return Math.min(
      STAR_COVER_EDGE,
      Math.max(640, Math.min(image.width, image.height))
    );
  }

  function makeSphereCoverTexture(image, size = STAR_SPHERE_EDGE) {
    const outSize = Math.max(256, Math.round(size));
    const out = makeCanvas(outSize, outSize);
    const outCtx = out.getContext("2d");
    const crop = Math.min(image.width, image.height);
    const srcSize = Math.min(1024, Math.max(256, Math.floor(crop)));
    const src = makeCanvas(srcSize, srcSize);
    const srcCtx = src.getContext("2d");
    srcCtx.imageSmoothingEnabled = true;
    srcCtx.imageSmoothingQuality = "high";
    srcCtx.drawImage(
      image,
      (image.width - crop) / 2,
      (image.height - crop) / 2,
      crop,
      crop,
      0,
      0,
      srcSize,
      srcSize
    );
    const srcData = srcCtx.getImageData(0, 0, srcSize, srcSize).data;
    const imageData = outCtx.createImageData(outSize, outSize);
    const data = imageData.data;
    const lightLength = Math.hypot(-0.38, 0.52, 0.76);
    const Lx = -0.38 / lightLength;
    const Ly = 0.52 / lightLength;
    const Lz = 0.76 / lightLength;
    const halfLength = Math.hypot(Lx, Ly, Lz + 1);
    const Hx = Lx / halfLength;
    const Hy = Ly / halfLength;
    const Hz = (Lz + 1) / halfLength;

    for (let y = 0; y < outSize; y += 1) {
      const ny = ((y + 0.5) / outSize) * 2 - 1;
      for (let x = 0; x < outSize; x += 1) {
        const nx = ((x + 0.5) / outSize) * 2 - 1;
        const r2 = nx * nx + ny * ny;
        if (r2 >= 1) continue;
        const radius = Math.sqrt(r2);
        const nz = Math.sqrt(Math.max(0, 1 - r2));
        const lon = Math.atan2(nx, nz);
        const lat = Math.asin(-ny);
        const u = 0.5 + lon / Math.PI;
        const v = 0.5 - lat / Math.PI;
        const sx = clamp(Math.round(u * (srcSize - 1)), 0, srcSize - 1);
        const sy = clamp(Math.round(v * (srcSize - 1)), 0, srcSize - 1);
        const si = (sy * srcSize + sx) * 4;
        const nY = -ny;
        const diffuse = 0.3 + 0.7 * Math.max(0, nx * Lx + nY * Ly + nz * Lz);
        const specular =
          Math.pow(Math.max(0, nx * Hx + nY * Hy + nz * Hz), 34) * 0.2;
        const rim = Math.pow(1 - nz, 2.1) * 0.08;
        const edge = Math.min(1, (1 - radius) * outSize * 0.9);
        const di = (y * outSize + x) * 4;
        data[di] = clamp(
          srcData[si] * diffuse + specular * 255 + rim * 110,
          0,
          255
        );
        data[di + 1] = clamp(
          srcData[si + 1] * diffuse + specular * 255 + rim * 110,
          0,
          255
        );
        data[di + 2] = clamp(
          srcData[si + 2] * diffuse + specular * 255 + rim * 110,
          0,
          255
        );
        data[di + 3] = Math.round(255 * edge);
      }
    }
    outCtx.putImageData(imageData, 0, 0);
    return out;
  }

  function makePlanetTexture(image, size = PLANET_TEXTURE_EDGE) {
    const c = makeCanvas(size, size);
    const x = c.getContext("2d");
    const scale = Math.max(size / image.width, size / image.height);
    const dw = image.width * scale;
    const dh = image.height * scale;
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = "high";
    x.filter = "saturate(1.04) contrast(1.025)";
    x.drawImage(image, (size - dw) / 2, (size - dh) / 2, dw, dh);
    x.filter = "none";
    return c;
  }

  let grainCanvasCache = null;
  let grainPatternCache = null;

  function getGrainPattern(context) {
    if (!grainPatternCache) {
      grainPatternCache = context.createPattern(getGrainCanvas(), "repeat");
    }
    return grainPatternCache;
  }

  function getGrainCanvas() {
    if (!grainCanvasCache) {
      const size = 160;
      const canvas = makeCanvas(size, size);
      const g = canvas.getContext("2d");
      const imageData = g.createImageData(size, size);
      const data = imageData.data;
      const rand = mulberry32(90210);
      for (let i = 0; i < data.length; i += 4) {
        const v = 112 + Math.floor(rand() * 32);
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
      }
      g.putImageData(imageData, 0, 0);
      grainCanvasCache = canvas;
    }
    return grainCanvasCache;
  }

  function makeDistantGalaxySprite(seed, kind, tint) {
    const size = 256;
    const c = makeCanvas(size, size);
    const x = c.getContext("2d");
    const rand = mulberry32(seed);
    x.clearRect(0, 0, size, size);
    x.save();
    x.translate(size / 2, size / 2);
    x.rotate(rand() * TAU);
    const squash = kind === 2 ? 0.2 : 0.4 + rand() * 0.16;
    x.scale(1, squash);
    x.globalCompositeOperation = "lighter";
    const radius = size * 0.43;

    const disk = x.createRadialGradient(0, 0, 0, 0, 0, radius);
    disk.addColorStop(0, "rgba(255,255,255,0.7)");
    disk.addColorStop(0.09, `rgba(${tint[0]},${tint[1]},${tint[2]},0.55)`);
    disk.addColorStop(0.3, `rgba(${tint[0]},${tint[1]},${tint[2]},0.28)`);
    disk.addColorStop(0.64, `rgba(${tint[0]},${tint[1]},${tint[2]},0.1)`);
    disk.addColorStop(1, `rgba(${tint[0]},${tint[1]},${tint[2]},0)`);
    x.fillStyle = disk;
    x.beginPath();
    x.arc(0, 0, radius, 0, TAU);
    x.fill();

    const core = x.createRadialGradient(0, 0, 0, 0, 0, radius * 0.2);
    core.addColorStop(0, "rgba(255,255,255,0.86)");
    core.addColorStop(0.32, `rgba(${tint[0]},${tint[1]},${tint[2]},0.3)`);
    core.addColorStop(1, `rgba(${tint[0]},${tint[1]},${tint[2]},0)`);
    x.fillStyle = core;
    x.beginPath();
    x.arc(0, 0, radius * 0.2, 0, TAU);
    x.fill();

    if (kind === 0) {
      for (let arm = 0; arm < 2; arm += 1) {
        x.beginPath();
        for (let i = 0; i <= 26; i += 1) {
          const t = i / 26;
          const angle = arm * Math.PI + t * 2.5 + 0.35;
          const rr = radius * (0.14 + t * 0.8);
          const px = Math.cos(angle) * rr;
          const py = Math.sin(angle) * rr;
          if (i === 0) x.moveTo(px, py);
          else x.lineTo(px, py);
        }
        x.strokeStyle = `rgba(${tint[0]},${tint[1]},${tint[2]},0.17)`;
        x.lineWidth = radius * 0.055;
        x.stroke();
        for (let i = 0; i < 22; i += 1) {
          const t = i / 21;
          const angle = arm * Math.PI + t * 2.5 + 0.35;
          const rr = radius * (0.14 + t * 0.8);
          const alpha = 0.18 * (1 - t) + 0.025;
          x.fillStyle = `rgba(${tint[0]},${tint[1]},${tint[2]},${alpha})`;
          x.beginPath();
          x.arc(
            Math.cos(angle) * rr,
            Math.sin(angle) * rr,
            1.15 + (1 - t) * 2.1,
            0,
            TAU
          );
          x.fill();
        }
      }
    }
    x.restore();

    x.globalCompositeOperation = "destination-in";
    const mask = x.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.51
    );
    mask.addColorStop(0, "rgba(0,0,0,1)");
    mask.addColorStop(0.62, "rgba(0,0,0,0.94)");
    mask.addColorStop(0.86, "rgba(0,0,0,0.42)");
    mask.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = mask;
    x.fillRect(0, 0, size, size);
    x.globalCompositeOperation = "source-over";
    return c;
  }

  function makeClusterHaloSprite(rgb) {
    const size = 256;
    const c = makeCanvas(size, size);
    const x = c.getContext("2d");
    const rand = mulberry32(rgb[0] * 97 + rgb[1] * 31 + rgb[2]);
    x.globalCompositeOperation = "lighter";
    const g = x.createRadialGradient(128, 128, 4, 128, 128, 126);
    g.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.48)`);
    g.addColorStop(0.2, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.2)`);
    g.addColorStop(0.55, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.055)`);
    g.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);
    for (let i = 0; i < 110; i += 1) {
      const angle = rand() * TAU;
      const radius = Math.pow(rand(), 1.7) * 108;
      const px = 128 + Math.cos(angle) * radius;
      const py = 128 + Math.sin(angle) * radius * (0.72 + rand() * 0.26);
      const s = 0.5 + rand() * 1.7;
      x.fillStyle = `rgba(235,245,255,${0.12 + rand() * 0.6})`;
      x.fillRect(px, py, s, s);
    }
    return c;
  }

  function makeNebulaTexture(colors, seed) {
    const size = 760;
    const raw = makeCanvas(size, size);
    const x = raw.getContext("2d");
    const rand = mulberry32(seed);
    x.clearRect(0, 0, size, size);
    x.globalCompositeOperation = "lighter";

    for (let i = 0; i < 26; i += 1) {
      const color = colors[i % colors.length];
      const px = size * (0.2 + rand() * 0.6);
      const py = size * (0.2 + rand() * 0.6);
      const r = size * (0.08 + rand() * 0.25);
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(${color[0]},${color[1]},${color[2]},0.16)`);
      g.addColorStop(0.32, `rgba(${color[0]},${color[1]},${color[2]},0.06)`);
      g.addColorStop(0.7, `rgba(${color[0]},${color[1]},${color[2]},0.016)`);
      g.addColorStop(1, `rgba(${color[0]},${color[1]},${color[2]},0)`);
      x.fillStyle = g;
      x.fillRect(0, 0, size, size);
    }

    for (let i = 0; i < 30; i += 1) {
      const color = colors[i % colors.length];
      const px = size * (0.2 + rand() * 0.6);
      const py = size * (0.2 + rand() * 0.6);
      const w = size * (0.1 + rand() * 0.3);
      const h = size * (0.028 + rand() * 0.065);
      x.save();
      x.translate(px, py);
      x.rotate(rand() * TAU);
      x.scale(1, h / w);
      const g = x.createRadialGradient(0, 0, 0, 0, 0, w);
      g.addColorStop(0, `rgba(${color[0]},${color[1]},${color[2]},0.07)`);
      g.addColorStop(0.42, `rgba(${color[0]},${color[1]},${color[2]},0.04)`);
      g.addColorStop(0.76, `rgba(${color[0]},${color[1]},${color[2]},0.012)`);
      g.addColorStop(1, `rgba(${color[0]},${color[1]},${color[2]},0)`);
      x.fillStyle = g;
      x.beginPath();
      x.arc(0, 0, w, 0, TAU);
      x.fill();
      x.restore();
    }

    for (let i = 0; i < 90; i += 1) {
      const color = colors[i % colors.length];
      const px = size * (0.16 + rand() * 0.68);
      const py = size * (0.16 + rand() * 0.68);
      const s = 0.6 + rand() * 1.6;
      const g = x.createRadialGradient(px, py, 0, px, py, s * 2.6);
      g.addColorStop(0, `rgba(${color[0]},${color[1]},${color[2]},0.14)`);
      g.addColorStop(1, `rgba(${color[0]},${color[1]},${color[2]},0)`);
      x.fillStyle = g;
      x.fillRect(px - s * 2.6, py - s * 2.6, s * 5.2, s * 5.2);
    }

    x.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 9; i += 1) {
      const px = size * (0.18 + rand() * 0.64);
      const py = size * (0.18 + rand() * 0.64);
      const r = size * (0.05 + rand() * 0.18);
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, "rgba(0,0,0,0.16)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, size, size);
    }

    // Blur the whole cloud before masking so the internal wisps cannot end in
    // hard strokes, then cut it with a long radial feather. The square bitmap
    // boundary and the rotated corners are both fully transparent.
    const c = makeCanvas(size, size);
    const fx = c.getContext("2d");
    fx.filter = "blur(12px)";
    fx.drawImage(raw, 0, 0);
    fx.filter = "none";

    const vignette = fx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.1,
      size * 0.5,
      size * 0.5,
      size * 0.52
    );
    vignette.addColorStop(0, "rgba(0,0,0,1)");
    vignette.addColorStop(0.56, "rgba(0,0,0,0.94)");
    vignette.addColorStop(0.78, "rgba(0,0,0,0.55)");
    vignette.addColorStop(0.92, "rgba(0,0,0,0.16)");
    vignette.addColorStop(1, "rgba(0,0,0,0)");
    fx.globalCompositeOperation = "destination-in";
    fx.fillStyle = vignette;
    fx.fillRect(0, 0, size, size);
    fx.globalCompositeOperation = "source-over";
    return c;
  }

  // ---------------------------------------------------------------------------
  // Deep-space backdrop
  // ---------------------------------------------------------------------------

  const STAR_PALETTE = [
    [214, 231, 255],
    [255, 251, 244],
    [255, 225, 194],
    [196, 211, 255],
    [235, 208, 255],
    [166, 231, 255],
  ];

  function makeStarSprite(rgb) {
    const size = 64;
    const c = makeCanvas(size, size);
    const x = c.getContext("2d");
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,0.98)");
    g.addColorStop(0.12, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.82)`);
    g.addColorStop(0.38, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.2)`);
    g.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);
    return c;
  }

  function makeStarFlareSprite() {
    const size = 256;
    const c = makeCanvas(size, size);
    const x = c.getContext("2d");
    x.translate(size / 2, size / 2);
    x.globalCompositeOperation = "lighter";
    const horizontal = x.createLinearGradient(-size / 2, 0, size / 2, 0);
    horizontal.addColorStop(0, "rgba(255,255,255,0)");
    horizontal.addColorStop(0.38, "rgba(209,232,255,0.07)");
    horizontal.addColorStop(0.5, "rgba(255,255,255,0.7)");
    horizontal.addColorStop(0.62, "rgba(209,232,255,0.07)");
    horizontal.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = horizontal;
    x.fillRect(-size / 2, -0.65, size, 1.3);
    const vertical = x.createLinearGradient(0, -size / 2, 0, size / 2);
    vertical.addColorStop(0, "rgba(255,255,255,0)");
    vertical.addColorStop(0.4, "rgba(209,232,255,0.06)");
    vertical.addColorStop(0.5, "rgba(255,255,255,0.55)");
    vertical.addColorStop(0.6, "rgba(209,232,255,0.06)");
    vertical.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = vertical;
    x.fillRect(-0.55, -size / 2, 1.1, size);
    return c;
  }

  function buildStarField() {
    const rand = mulberry32(20261206);
    const compactStars =
      window.innerWidth < 760 ||
      (typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 4);
    const dust = STAR_PALETTE.map(() => []);
    const midDust = STAR_PALETTE.map(() => []);
    const farDust = STAR_PALETTE.map(() => []);
    const bright = [];
    const clusters = [];

    const randomUnit = () => {
      const u = rand() * 2 - 1;
      const theta = rand() * TAU;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      return { x: s * Math.cos(theta), y: u, z: s * Math.sin(theta) };
    };

    const addStar = (pos, options) => {
      const colorIndex = options.colorIndex ?? Math.floor(rand() * STAR_PALETTE.length);
      const star = {
        x: pos.x,
        y: pos.y,
        z: pos.z,
        size: options.size,
        alpha: options.alpha,
        colorIndex,
        phase: rand() * TAU,
        twinkle: 0.45 + rand() * 1.2,
      };
      if (options.bright) bright.push(star);
      else dust[colorIndex].push(star);
    };

    const addFarStar = (pos, options) => {
      const colorIndex =
        options.colorIndex ?? Math.floor(rand() * STAR_PALETTE.length);
      farDust[colorIndex].push({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        size: options.size,
        phase: rand() * TAU,
        twinkle: 0.45 + rand() * 1.2,
      });
    };

    const addMidStar = (pos, options) => {
      const colorIndex =
        options.colorIndex ?? Math.floor(rand() * STAR_PALETTE.length);
      midDust[colorIndex].push({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        size: options.size,
        phase: rand() * TAU,
        twinkle: 0.45 + rand() * 1.2,
      });
    };

    for (let i = 0; i < (compactStars ? 950 : 1500); i += 1) {
      const dir = randomUnit();
      const r = 9200 + Math.pow(rand(), 0.58) * 17800;
      const isBright = rand() < 0.038;
      addStar(
        { x: dir.x * r, y: dir.y * r, z: dir.z * r },
        {
          size: isBright ? 0.8 + rand() * 1.45 : 0.28 + Math.pow(rand(), 2) * 0.92,
          alpha: isBright ? 0.62 + rand() * 0.38 : 0.16 + rand() * 0.46,
          bright: isBright,
        }
      );
    }

    for (let i = 0; i < (compactStars ? 430 : 600); i += 1) {
      const theta = rand() * TAU;
      const r = 9000 + Math.pow(rand(), 0.56) * 16000;
      const lat = (rand() + rand() + rand() - 1.5) * 0.22;
      let x = Math.cos(theta) * r;
      let y = lat * r;
      let z = Math.sin(theta) * r;
      const tilt = 0.46;
      const tx = x * Math.cos(tilt) - y * Math.sin(tilt);
      const ty = x * Math.sin(tilt) + y * Math.cos(tilt);
      x = tx;
      y = ty;
      const isBright = rand() < 0.05;
      addStar(
        { x, y, z },
        {
          size: isBright ? 0.75 + rand() * 1.2 : 0.24 + Math.pow(rand(), 2) * 0.72,
          alpha: isBright ? 0.56 + rand() * 0.34 : 0.14 + rand() * 0.38,
          colorIndex: rand() < 0.22 ? 2 : rand() < 0.5 ? 0 : 4,
          bright: isBright,
        }
      );
    }

    for (let i = 0; i < (compactStars ? 58 : 95); i += 1) {
      const dir = randomUnit();
      const r = 6200 + rand() * 5600;
      addStar(
        { x: dir.x * r, y: dir.y * r, z: dir.z * r },
        {
          size: 0.28 + rand() * 0.7,
          alpha: 0.1 + rand() * 0.28,
          colorIndex: Math.floor(rand() * STAR_PALETTE.length),
          bright: rand() < 0.008,
        }
      );
    }

    // A small middle shell fills the zoom midpoint, where the near field has
    // already thinned and the far shell is still too distant to read.
    for (let i = 0; i < (compactStars ? 550 : 900); i += 1) {
      const dir = randomUnit();
      const r = 13000 + Math.pow(rand(), 0.7) * 15500;
      addMidStar(
        { x: dir.x * r, y: dir.y * r, z: dir.z * r },
        {
          size: 0.2 + Math.pow(rand(), 2) * 0.58,
          colorIndex: Math.floor(rand() * STAR_PALETTE.length),
        }
      );
    }

    // A faint far shell keeps the deep background populated when the camera
    // pulls far back, without crowding the near decorative stars.
    for (let i = 0; i < (compactStars ? 1600 : 2600); i += 1) {
      const dir = randomUnit();
      const r = 22000 + Math.pow(rand(), 0.58) * 32000;
      addFarStar(
        { x: dir.x * r, y: dir.y * r, z: dir.z * r },
        {
          size: 0.18 + Math.pow(rand(), 2) * 0.62,
          colorIndex: Math.floor(rand() * STAR_PALETTE.length),
        }
      );
    }

    // A few larger distant lights break up the shell so the far view is not a
    // uniform field of identical dots.
    for (let i = 0; i < (compactStars ? 64 : 96); i += 1) {
      const dir = randomUnit();
      const r = 30000 + rand() * 24000;
      addStar(
        { x: dir.x * r, y: dir.y * r, z: dir.z * r },
        {
          size: 0.8 + rand() * 1.1,
          alpha: 0.45 + rand() * 0.35,
          colorIndex: Math.floor(rand() * STAR_PALETTE.length),
          bright: true,
        }
      );
    }

    // Four clusters, spread evenly around the sky and pushed farther out.
    // Their member counts are lower and their extents larger so individual
    // decorative stars keep a readable gap instead of clumping together.
    const clusterSpecs = [
      { theta: 0.4, phi: 0.1, r: 15000, extent: 620, color: 0, size: 1120 },
      { theta: 1.97, phi: -0.24, r: 18500, extent: 520, color: 2, size: 880 },
      { theta: 3.54, phi: 0.2, r: 13500, extent: 680, color: 4, size: 1180 },
      { theta: 5.11, phi: -0.1, r: 21500, extent: 560, color: 1, size: 940 },
      { theta: 0.95, phi: 0.48, r: 26500, extent: 760, color: 3, size: 1040 },
      { theta: 4.32, phi: -0.42, r: 24500, extent: 720, color: 0, size: 980 },
    ];

    for (const spec of clusterSpecs) {
      const r = spec.r;
      const cosPhi = Math.cos(spec.phi);
      const center = {
        x: Math.cos(spec.theta) * cosPhi * r,
        y: Math.sin(spec.phi) * r,
        z: Math.sin(spec.theta) * cosPhi * r,
      };
      const rgb = STAR_PALETTE[spec.color];
      const halo = makeClusterHaloSprite(rgb);
      clusters.push({
        center,
        size: spec.size,
        sprite: halo,
        alpha: 0.42 + rand() * 0.24,
      });
      const members = compactStars
        ? 26 + Math.floor(rand() * 20)
        : 38 + Math.floor(rand() * 32);
      for (let i = 0; i < members; i += 1) {
        const u = rand() * 2 - 1;
        const theta = rand() * TAU;
        const s = Math.sqrt(Math.max(0, 1 - u * u));
        const spread = spec.extent * (0.18 + Math.pow(rand(), 0.65));
        const pos = {
          x: center.x + s * Math.cos(theta) * spread,
          y: center.y + u * spread * 0.8,
          z: center.z + s * Math.sin(theta) * spread,
        };
        addStar(pos, {
          size: 0.35 + Math.pow(rand(), 1.8) * 1.25,
          alpha: 0.24 + rand() * 0.62,
          colorIndex: spec.color,
          bright: i < 12 || rand() < 0.06,
        });
      }
    }

    bright.sort((a, b) => b.alpha + b.size - (a.alpha + a.size));
    bright.forEach((star, i) => {
      star.flare = i < 18 && !reduceMotion;
    });

    const nebulaPalettes = [
      [
        [99, 76, 201],
        [64, 137, 191],
        [178, 94, 173],
      ],
      [
        [181, 101, 94],
        [211, 150, 112],
        [82, 84, 179],
      ],
      [
        [66, 177, 160],
        [54, 116, 174],
        [125, 91, 197],
      ],
      [
        [130, 74, 150],
        [87, 64, 156],
        [191, 112, 126],
      ],
    ];

    const textures = nebulaPalettes.map((palette, i) =>
      makeNebulaTexture(palette, 1900 + i * 771)
    );
    const nebulae = [];
    // Nebulae are sky directions, not nearby world objects. They are projected
    // at infinity, so zooming out or orbiting can never push the camera into
    // one of them and make a huge, hard-edged billboard appear.
    const baseAngle = 0;
    const nebulaSpecs = [
      // Three larger clouds and four smaller ones, spread through the full
      // azimuth and lifted above/below the galactic plane.
      { a: 0.1, y: 0.2, angular: 0.24, tex: 1, alpha: 0.42 },
      { a: 0.95, y: 0.12, angular: 0.46, tex: 0, alpha: 0.58 },
      { a: 1.85, y: -0.48, angular: 0.22, tex: 2, alpha: 0.4 },
      { a: 2.8, y: 0.42, angular: 0.42, tex: 3, alpha: 0.5 },
      { a: 3.7, y: -0.22, angular: 0.26, tex: 1, alpha: 0.45 },
      { a: 4.55, y: 0.55, angular: 0.28, tex: 2, alpha: 0.44 },
      { a: 5.4, y: -0.38, angular: 0.44, tex: 0, alpha: 0.52 },
      { a: 0.62, y: 0.58, angular: 0.3, tex: 3, alpha: 0.24 },
      { a: 2.45, y: -0.62, angular: 0.34, tex: 0, alpha: 0.26 },
      { a: 4.02, y: 0.66, angular: 0.27, tex: 2, alpha: 0.22 },
      { a: 5.82, y: -0.58, angular: 0.38, tex: 1, alpha: 0.25 },
      { a: 0.32, y: 0.48, angular: 0.62, tex: 0, alpha: 0.14 },
      { a: 3.18, y: -0.5, angular: 0.7, tex: 3, alpha: 0.13 },
      { a: 0.46, y: 0.62, angular: 0.54, tex: 2, alpha: 0.17 },
      { a: 5.74, y: -0.56, angular: 0.5, tex: 3, alpha: 0.15 },
    ];
    for (let i = 0; i < nebulaSpecs.length; i += 1) {
      const spec = nebulaSpecs[i];
      const angle = baseAngle + spec.a;
      const dir = {
        x: Math.cos(angle) * Math.cos(spec.y),
        y: Math.sin(spec.y),
        z: Math.sin(angle) * Math.cos(spec.y),
      };
      nebulae.push({
        dir,
        angular: spec.angular,
        texture: textures[spec.tex],
        alpha: spec.alpha,
        seed: rand() * TAU,
        spin: (rand() - 0.5) * 0.000008,
      });
    }

    const distantGalaxyTextures = [
      makeDistantGalaxySprite(8101, 0, [194, 212, 255]),
      makeDistantGalaxySprite(8102, 1, [255, 226, 198]),
      makeDistantGalaxySprite(8103, 2, [218, 205, 255]),
      makeDistantGalaxySprite(8104, 0, [186, 232, 255]),
    ];
    const distantGalaxies = [];
    const distantGalaxySpecs = [
      // The original small ones, kept as faint pinpricks of structure.
      { a: 0.2, y: -0.3, angular: 0.075, tex: 0, alpha: 0.34 },
      { a: 1.25, y: 0.38, angular: 0.055, tex: 1, alpha: 0.28 },
      { a: 2.2, y: -0.5, angular: 0.065, tex: 2, alpha: 0.32 },
      { a: 3.3, y: 0.18, angular: 0.045, tex: 3, alpha: 0.24 },
      { a: 4.3, y: -0.12, angular: 0.07, tex: 0, alpha: 0.3 },
      { a: 5.3, y: 0.46, angular: 0.05, tex: 1, alpha: 0.26 },
      { a: 0.78, y: 0.62, angular: 0.034, tex: 2, alpha: 0.23 },
      { a: 1.72, y: -0.58, angular: 0.026, tex: 3, alpha: 0.2 },
      { a: 2.63, y: 0.34, angular: 0.03, tex: 0, alpha: 0.22 },
      { a: 3.86, y: -0.46, angular: 0.038, tex: 1, alpha: 0.25 },
      { a: 0.18, y: -0.28, angular: 0.024, tex: 2, alpha: 0.2 },
      { a: 2.14, y: 0.52, angular: 0.031, tex: 3, alpha: 0.22 },
      { a: 5.66, y: -0.34, angular: 0.027, tex: 0, alpha: 0.2 },
      { a: 0.54, y: -0.56, angular: 0.13, tex: 1, alpha: 0.24 },
      { a: 5.62, y: 0.48, angular: 0.11, tex: 2, alpha: 0.22 },
    ];
    for (const spec of distantGalaxySpecs) {
      const angle = spec.a;
      const dir = {
        x: Math.cos(angle) * Math.cos(spec.y),
        y: Math.sin(spec.y),
        z: Math.sin(angle) * Math.cos(spec.y),
      };
      distantGalaxies.push({
        dir,
        angular: spec.angular,
        texture: distantGalaxyTextures[spec.tex],
        alpha: spec.alpha,
        rotation: rand() * TAU,
        spin: (rand() - 0.5) * 0.000003,
      });
    }

    const skyStars = [];
    for (let i = 0; i < 48; i += 1) {
      const dir = randomUnit();
      const large = i < 9;
      skyStars.push({
        dir,
        size: large ? 1.35 + rand() * 1.15 : 0.34 + rand() * 0.86,
        alpha: large ? 0.42 + rand() * 0.4 : 0.16 + rand() * 0.45,
        colorIndex: Math.floor(rand() * STAR_PALETTE.length),
        phase: rand() * TAU,
        flare: large && i < 5,
      });
    }

    starField = {
      dust,
      midDust,
      farDust,
      bright,
      clusters,
      distantGalaxies,
      nebulae,
      skyStars,
      volume: buildVolumeStars(compactStars),
      sprites: STAR_PALETTE.map(makeStarSprite),
      flareSprite: makeStarFlareSprite(),
    };
  }

  // ---------------------------------------------------------------------------
  // Deep volume star field
  //
  // A fixed, deterministic 3D volume around the catalogue is sampled in world
  // space. It is not a shell around the origin and not a camera-locked sphere:
  // the camera flies through it, so near stars, mid stars and far stars move at
  // different rates and there are no cell-boundary pops while rotating.
  // ---------------------------------------------------------------------------
  function buildVolumeStars(compactStars) {
    const rand = mulberry32(20261207);
    const count = compactStars ? 2200 : 4400;
    const stars = [];
    for (let i = 0; i < count; i += 1) {
      const y = rand() * 2 - 1;
      const theta = rand() * TAU;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const radius = 155000 * Math.cbrt(rand());
      const bright = rand() < 0.035;
      stars.push({
        x: Math.cos(theta) * ring * radius,
        y: y * radius,
        z: Math.sin(theta) * ring * radius,
        size: 0.42 + Math.pow(rand(), 1.7) * (bright ? 1.8 : 1.25),
        color: Math.floor(rand() * STAR_PALETTE.length),
        alpha: bright ? 0.5 + rand() * 0.38 : 0.24 + rand() * 0.42,
        phase: rand() * TAU,
        bright,
      });
    }
    return stars;
  }

  function drawVolumetricStars(basis, now) {
    if (!starField?.volume?.length) return;
    const { pos, forward, right, up } = basis;
    const focal = view.focal;
    const paths = STAR_PALETTE.map(() => new Path2D());
    const brightStars = [];
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const star of starField.volume) {
      const rx = star.x - pos.x;
      const ry = star.y - pos.y;
      const rz = star.z - pos.z;
      const depth = rx * forward.x + ry * forward.y + rz * forward.z;
      if (depth <= 5) continue;
      const inv = focal / depth;
      const sx = frame.cx + (rx * right.x + ry * right.y + rz * right.z) * inv;
      const sy = frame.cy - (rx * up.x + ry * up.y + rz * up.z) * inv;
      if (sx < -14 || sx > view.w + 14 || sy < -14 || sy > view.h + 14) {
        continue;
      }
      const size = Math.max(
        0.34,
        Math.min(2.25, star.size * clamp(inv * 9.5, 0.32, 2.15))
      );
      if (star.bright) {
        brightStars.push({ star, sx, sy, size, depth });
      } else {
        const path = paths[star.color];
        path.moveTo(sx + size, sy);
        path.arc(sx, sy, size, 0, TAU);
      }
    }
    const twinkle = reduceMotion
      ? 0.94
      : 0.88 + Math.sin(now * 0.00021) * 0.08;
    ctx.globalAlpha = 0.58 * twinkle;
    for (let colorIndex = 0; colorIndex < paths.length; colorIndex += 1) {
      const [r, g, b] = STAR_PALETTE[colorIndex];
      ctx.fillStyle = `rgba(${r},${g},${b},0.78)`;
      ctx.fill(paths[colorIndex]);
    }
    for (const item of brightStars) {
      const { star, sx, sy, size, depth } = item;
      const glow = Math.max(
        2.1,
        Math.min(14, size * clamp(7600 / depth, 0.35, 2.8) * 3.2)
      );
      const localTwinkle = reduceMotion
        ? 0.92
        : 0.72 + Math.sin(now * 0.0004 + star.phase) * 0.24;
      ctx.globalAlpha = star.alpha * localTwinkle * 0.78;
      ctx.drawImage(
        starField.sprites[star.color],
        sx - glow,
        sy - glow,
        glow * 2,
        glow * 2
      );
      ctx.globalAlpha = star.alpha * localTwinkle;
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      const dot = Math.max(0.7, size * 0.5);
      ctx.fillRect(sx - dot / 2, sy - dot / 2, dot, dot);
    }
    ctx.restore();
  }

  const gpuStars = {
    active: false,
    gl: null,
    program: null,
    buffer: null,
    data: null,
    stars: [],
    locations: null,
    contextLost: false,
  };

  function compileStarShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(log || "star shader compile failed");
    }
    return shader;
  }

  function buildGpuStarList() {
    if (!starField) return [];
    const out = [];
    const addGroup = (groups, kind) => {
      for (let colorIndex = 0; colorIndex < groups.length; colorIndex += 1) {
        const group = groups[colorIndex];
        for (let i = 0; i < group.length; i += 1) {
          const star = group[i];
          out.push({
            x: star.x,
            y: star.y,
            z: star.z,
            size: star.size,
            colorIndex,
            kind,
          });
        }
      }
    };
    addGroup(starField.farDust, "far");
    addGroup(starField.midDust, "mid");
    addGroup(starField.dust, "dust");
    return out;
  }

  function initGpuStars() {
    if (new URLSearchParams(location.search).has("nogpu")) return false;
    if (!bctx || !starGlCanvas) return false;
    const gl =
      starGlCanvas.getContext("webgl", {
        alpha: true,
        antialias: false,
        depth: false,
        premultipliedAlpha: true,
        powerPreference: "high-performance",
      }) || starGlCanvas.getContext("experimental-webgl");
    if (!gl) return false;

    try {
      const vertexSource = [
        "attribute vec2 aPos;",
        "attribute float aSize;",
        "attribute vec4 aColor;",
        "uniform vec2 uResolution;",
        "uniform float uDpr;",
        "uniform float uMaxPoint;",
        "varying vec4 vColor;",
        "void main() {",
        "  vec2 clip = vec2(aPos.x / uResolution.x * 2.0 - 1.0, 1.0 - aPos.y / uResolution.y * 2.0);",
        "  gl_Position = vec4(clip, 0.0, 1.0);",
        "  gl_PointSize = min(uMaxPoint, max(1.0, aSize * uDpr * 2.15));",
        "  vColor = aColor;",
        "}",
      ].join("\n");
      const fragmentSource = [
        "precision mediump float;",
        "varying vec4 vColor;",
        "void main() {",
        "  vec2 p = gl_PointCoord - 0.5;",
        "  float d = length(p) * 2.0;",
        "  float core = smoothstep(0.52, 0.0, d);",
        "  float halo = pow(max(0.0, 1.0 - d), 2.2);",
        "  gl_FragColor = vec4(vColor.rgb, vColor.a * (core * 0.95 + halo * 0.42));",
        "}",
      ].join("\n");

      const vertex = compileStarShader(gl, gl.VERTEX_SHADER, vertexSource);
      const fragment = compileStarShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
      const program = gl.createProgram();
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || "star program link failed");
      }

      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, 1, gl.DYNAMIC_DRAW);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE);
      gl.disable(gl.DEPTH_TEST);

      gpuStars.gl = gl;
      gpuStars.program = program;
      gpuStars.buffer = buffer;
      gpuStars.stars = buildGpuStarList();
      gpuStars.data = new Float32Array(Math.max(1, gpuStars.stars.length) * 7);
      gpuStars.locations = {
        aPos: gl.getAttribLocation(program, "aPos"),
        aSize: gl.getAttribLocation(program, "aSize"),
        aColor: gl.getAttribLocation(program, "aColor"),
        uResolution: gl.getUniformLocation(program, "uResolution"),
        uDpr: gl.getUniformLocation(program, "uDpr"),
        uMaxPoint: gl.getUniformLocation(program, "uMaxPoint"),
      };
      gpuStars.active = true;
      starGlCanvas.style.display = "block";

      starGlCanvas.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        gpuStars.contextLost = true;
        gpuStars.active = false;
        starGlCanvas.style.display = "none";
      });
      starGlCanvas.addEventListener("webglcontextrestored", () => {
        gpuStars.contextLost = false;
        initGpuStars();
      });
      return true;
    } catch (error) {
      gpuStars.active = false;
      starGlCanvas.style.display = "none";
      return false;
    }
  }

  function originStarFade() {
    // Cross-fade the origin-centred shells into the camera-local volume at
    // the widest zoom, where a sphere of fixed-radius points becomes obvious.
    const ratio = clamp(cam.dist / Math.max(1, overviewDistance()), 0, 1.4);
    return 1 - smoothstep(0.48, 1.06, ratio) * 0.62;
  }

  function drawGpuStars(basis, now) {
    if (!gpuStars.active || !gpuStars.gl || !starField) return;
    const gl = gpuStars.gl;
    const data = gpuStars.data;
    const stars = gpuStars.stars;
    const { pos, forward, right, up } = basis;
    const focal = view.focal;
    const dpr = view.dpr;
    const originFade = originStarFade();
    const dustFade = (reduceMotion
      ? 0.82
      : 0.72 + Math.sin(now * 0.0002) * 0.08) * originFade;

    let offset = 0;
    let visible = 0;
    for (let i = 0; i < stars.length; i += 1) {
      const star = stars[i];
      const rx = star.x - pos.x;
      const ry = star.y - pos.y;
      const rz = star.z - pos.z;
      const z = rx * forward.x + ry * forward.y + rz * forward.z;
      if (z <= 4) continue;
      const inv = focal / z;
      const sx = frame.cx + (rx * right.x + ry * right.y + rz * right.z) * inv;
      const sy = frame.cy - (rx * up.x + ry * up.y + rz * up.z) * inv;
      if (sx < -24 || sx > view.w + 24 || sy < -24 || sy > view.h + 24) continue;

      const rgb = STAR_PALETTE[star.colorIndex];
      let alpha = 0;
      let size = 1;
      if (star.kind === "far") {
        alpha = 0.82 * originFade;
        size = Math.max(1.4, star.size * clamp(inv * 0.48, 0.3, 1.1) * 2.7);
      } else if (star.kind === "mid") {
        alpha = 0.8 * originFade;
        size = Math.max(1.25, star.size * clamp(inv * 0.5, 0.34, 1.2) * 2.65);
      } else {
        alpha = dustFade * (1.05 + Math.sin(now * 0.0002 + star.colorIndex * 2.1) * 0.06);
        size = Math.max(1.2, star.size * clamp(inv * 0.52, 0.35, 1.5) * 2.6);
      }

      data[offset] = sx;
      data[offset + 1] = sy;
      data[offset + 2] = size;
      data[offset + 3] = rgb[0] / 255;
      data[offset + 4] = rgb[1] / 255;
      data[offset + 5] = rgb[2] / 255;
      data[offset + 6] = alpha;
      offset += 7;
      visible += 1;
    }

    gl.viewport(0, 0, starGlCanvas.width, starGlCanvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!visible) return;

    gl.useProgram(gpuStars.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gpuStars.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, offset), gl.DYNAMIC_DRAW);

    const stride = 7 * 4;
    gl.enableVertexAttribArray(gpuStars.locations.aPos);
    gl.vertexAttribPointer(gpuStars.locations.aPos, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(gpuStars.locations.aSize);
    gl.vertexAttribPointer(gpuStars.locations.aSize, 1, gl.FLOAT, false, stride, 2 * 4);
    gl.enableVertexAttribArray(gpuStars.locations.aColor);
    gl.vertexAttribPointer(gpuStars.locations.aColor, 4, gl.FLOAT, false, stride, 3 * 4);

    gl.uniform2f(gpuStars.locations.uResolution, view.w, view.h);
    gl.uniform1f(gpuStars.locations.uDpr, dpr);
    gl.uniform1f(gpuStars.locations.uMaxPoint, 24);
    gl.drawArrays(gl.POINTS, 0, visible);
  }

  function drawBackdropSky(target, basis, now) {
    if (!starField) return;
    const { pos, forward, right, up } = basis;
    const focal = view.focal;
    target.save();
    target.globalCompositeOperation = "lighter";

    const nebulaDraw = [];
    for (const n of starField.nebulae) {
      const depth = n.dir.x * forward.x + n.dir.y * forward.y + n.dir.z * forward.z;
      if (depth <= 0.12) continue;
      const sx =
        frame.cx + ((n.dir.x * right.x + n.dir.y * right.y + n.dir.z * right.z) / depth) * focal;
      const sy =
        frame.cy - ((n.dir.x * up.x + n.dir.y * up.y + n.dir.z * up.z) / depth) * focal;
      const size = Math.min(
        Math.tan(n.angular * 0.5) * 2 * focal,
        Math.max(view.w, view.h) * 2.4
      );
      if (
        size < 80 ||
        sx + size * 0.5 < 0 ||
        sx - size * 0.5 > view.w ||
        sy + size * 0.5 < 0 ||
        sy - size * 0.5 > view.h
      ) {
        continue;
      }
      nebulaDraw.push({ n, depth, sx, sy, size });
    }
    nebulaDraw.sort((a, b) => b.depth - a.depth);
    for (const item of nebulaDraw) {
      target.globalAlpha = item.n.alpha;
      target.save();
      target.translate(item.sx, item.sy);
      target.rotate(item.n.seed + now * item.n.spin);
      target.drawImage(item.n.texture, -item.size / 2, -item.size / 2, item.size, item.size);
      target.restore();
    }

    for (const galaxy of starField.distantGalaxies) {
      const depth =
        galaxy.dir.x * forward.x +
        galaxy.dir.y * forward.y +
        galaxy.dir.z * forward.z;
      if (depth <= 0.14) continue;
      const sx =
        frame.cx +
        ((galaxy.dir.x * right.x + galaxy.dir.y * right.y + galaxy.dir.z * right.z) / depth) *
          focal;
      const sy =
        frame.cy -
        ((galaxy.dir.x * up.x + galaxy.dir.y * up.y + galaxy.dir.z * up.z) / depth) * focal;
      const size = Math.min(
        Math.tan(galaxy.angular * 0.5) * 2 * focal,
        Math.max(view.w, view.h) * 1.4
      );
      if (
        size < 12 ||
        sx + size * 0.5 < 0 ||
        sx - size * 0.5 > view.w ||
        sy + size * 0.5 < 0 ||
        sy - size * 0.5 > view.h
      ) {
        continue;
      }
      target.globalAlpha = galaxy.alpha;
      target.save();
      target.translate(sx, sy);
      target.rotate(galaxy.rotation + now * galaxy.spin);
      target.drawImage(galaxy.texture, -size / 2, -size / 2, size, size);
      target.restore();
    }

    for (const cluster of starField.clusters) {
      const p = projectPoint(cluster.center, basis);
      if (!p) continue;
      const size = Math.min(cluster.size * p.scale, Math.max(view.w, view.h) * 1.5);
      if (
        size < 4 ||
        p.x + size / 2 < 0 ||
        p.x - size / 2 > view.w ||
        p.y + size / 2 < 0 ||
        p.y - size / 2 > view.h
      ) {
        continue;
      }
      target.globalAlpha = cluster.alpha * clamp(16000 / p.z, 0.25, 1) * originStarFade();
      target.drawImage(cluster.sprite, p.x - size / 2, p.y - size / 2, size, size);
    }
    target.restore();
  }

  function drawSkyDecorStars(basis, now) {
    if (!starField?.skyStars?.length) return;
    const { forward, right, up } = basis;
    const focal = view.focal;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const star of starField.skyStars) {
      const depth =
        star.dir.x * forward.x +
        star.dir.y * forward.y +
        star.dir.z * forward.z;
      if (depth <= 0.12) continue;
      const sx =
        frame.cx +
        ((star.dir.x * right.x + star.dir.y * right.y + star.dir.z * right.z) / depth) * focal;
      const sy =
        frame.cy -
        ((star.dir.x * up.x + star.dir.y * up.y + star.dir.z * up.z) / depth) * focal;
      if (sx < -90 || sx > view.w + 90 || sy < -90 || sy > view.h + 90) continue;
      const twinkle = reduceMotion
        ? 0.85
        : 0.72 + Math.sin(now * 0.00038 * (star.flare ? 1.7 : 1) + star.phase) * 0.24;
      const glow = 3.4 + star.size * (star.flare ? 8.5 : 5.2);
      const sprite = starField.sprites[star.colorIndex];
      ctx.globalAlpha = star.alpha * twinkle * 0.78;
      ctx.drawImage(sprite, sx - glow, sy - glow, glow * 2, glow * 2);
      if (star.flare) {
        const flare = glow * 2.9;
        ctx.globalAlpha = star.alpha * twinkle * 0.28;
        ctx.drawImage(
          starField.flareSprite,
          sx - flare,
          sy - flare,
          flare * 2,
          flare * 2
        );
      }
      ctx.globalAlpha = star.alpha * twinkle;
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      const dot = Math.max(0.8, star.size * 0.7);
      ctx.fillRect(sx - dot / 2, sy - dot / 2, dot, dot);
    }
    ctx.restore();
  }

  function drawBrightStars(basis, now) {
    if (!starField) return;
    const { pos, forward, right, up } = basis;
    const focal = view.focal;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const star of starField.bright) {
      const rx = star.x - pos.x;
      const ry = star.y - pos.y;
      const rz = star.z - pos.z;
      const z = rx * forward.x + ry * forward.y + rz * forward.z;
      if (z <= 4) continue;
      const inv = focal / z;
      const sx = frame.cx + (rx * right.x + ry * right.y + rz * right.z) * inv;
      const sy = frame.cy - (rx * up.x + ry * up.y + rz * up.z) * inv;
      if (sx < -80 || sx > view.w + 80 || sy < -80 || sy > view.h + 80) continue;
      const twinkle = reduceMotion
        ? 0.9
        : 0.7 + Math.sin(now * 0.00042 * star.twinkle + star.phase) * 0.26;
      const size = Math.max(0.8, star.size * clamp(inv * 0.62, 0.5, 2.1));
      const glowSize = size * (star.flare ? 8.2 : 5.8);
      const sprite = starField.sprites[star.colorIndex];
      ctx.globalAlpha = star.alpha * twinkle * 0.92 * originStarFade();
      ctx.drawImage(sprite, sx - glowSize, sy - glowSize, glowSize * 2, glowSize * 2);
      if (star.flare) {
        ctx.globalAlpha = star.alpha * twinkle * 0.42 * originStarFade();
        const flareSize = 30 + star.size * 18;
        ctx.drawImage(
          starField.flareSprite,
          sx - flareSize,
          sy - flareSize,
          flareSize * 2,
          flareSize * 2
        );
      }
      ctx.globalAlpha = clamp(star.alpha * 0.82, 0.1, 0.8) * originStarFade();
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      const dot = Math.max(0.7, size * 0.36);
      ctx.fillRect(sx - dot / 2, sy - dot / 2, dot, dot);
    }
    ctx.restore();
  }


  function drawBackdrop(basis, now) {
    if (!starField) return;
    const { pos, forward, right, up } = basis;
    const focal = view.focal;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    const nebulaDraw = [];
    for (const n of starField.nebulae) {
      const depth = n.dir.x * forward.x + n.dir.y * forward.y + n.dir.z * forward.z;
      if (depth <= 0.12) continue;
      const sx =
        frame.cx + ((n.dir.x * right.x + n.dir.y * right.y + n.dir.z * right.z) / depth) * focal;
      const sy =
        frame.cy - ((n.dir.x * up.x + n.dir.y * up.y + n.dir.z * up.z) / depth) * focal;
      const size = Math.min(
        Math.tan(n.angular * 0.5) * 2 * focal,
        Math.max(view.w, view.h) * 2.4
      );
      if (
        size < 80 ||
        sx + size * 0.5 < 0 ||
        sx - size * 0.5 > view.w ||
        sy + size * 0.5 < 0 ||
        sy - size * 0.5 > view.h
      ) {
        continue;
      }
      nebulaDraw.push({ n, depth, sx, sy, size });
    }
    nebulaDraw.sort((a, b) => b.depth - a.depth);
    for (const item of nebulaDraw) {
      ctx.globalAlpha = item.n.alpha;
      ctx.save();
      ctx.translate(item.sx, item.sy);
      ctx.rotate(item.n.seed + now * item.n.spin);
      ctx.drawImage(item.n.texture, -item.size / 2, -item.size / 2, item.size, item.size);
      ctx.restore();
    }

    for (const galaxy of starField.distantGalaxies) {
      const depth =
        galaxy.dir.x * forward.x +
        galaxy.dir.y * forward.y +
        galaxy.dir.z * forward.z;
      if (depth <= 0.14) continue;
      const sx =
        frame.cx +
        ((galaxy.dir.x * right.x +
          galaxy.dir.y * right.y +
          galaxy.dir.z * right.z) /
          depth) *
          focal;
      const sy =
        frame.cy -
        ((galaxy.dir.x * up.x +
          galaxy.dir.y * up.y +
          galaxy.dir.z * up.z) /
          depth) *
          focal;
      const size = Math.min(
        Math.tan(galaxy.angular * 0.5) * 2 * focal,
        Math.max(view.w, view.h) * 1.4
      );
      if (
        size < 12 ||
        sx + size * 0.5 < 0 ||
        sx - size * 0.5 > view.w ||
        sy + size * 0.5 < 0 ||
        sy - size * 0.5 > view.h
      ) {
        continue;
      }
      ctx.globalAlpha = galaxy.alpha;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(galaxy.rotation + now * galaxy.spin);
      ctx.drawImage(
        galaxy.texture,
        -size / 2,
        -size / 2,
        size,
        size
      );
      ctx.restore();
    }

    for (const cluster of starField.clusters) {
      const p = projectPoint(cluster.center, basis);
      if (!p) continue;
      const size = Math.min(cluster.size * p.scale, Math.max(view.w, view.h) * 1.5);
      if (
        size < 4 ||
        p.x + size / 2 < 0 ||
        p.x - size / 2 > view.w ||
        p.y + size / 2 < 0 ||
        p.y - size / 2 > view.h
      ) {
        continue;
      }
      ctx.globalAlpha = cluster.alpha * clamp(16000 / p.z, 0.25, 1) * originStarFade();
      ctx.drawImage(cluster.sprite, p.x - size / 2, p.y - size / 2, size, size);
    }
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    for (let colorIndex = 0; colorIndex < starField.farDust.length; colorIndex += 1) {
      const group = starField.farDust[colorIndex];
      if (!group.length) continue;
      const [r, g, b] = STAR_PALETTE[colorIndex];
      ctx.beginPath();
      for (let i = 0; i < group.length; i += 1) {
        const star = group[i];
        const rx = star.x - pos.x;
        const ry = star.y - pos.y;
        const rz = star.z - pos.z;
        const z = rx * forward.x + ry * forward.y + rz * forward.z;
        if (z <= 4) continue;
        const inv = focal / z;
        const sx = frame.cx + (rx * right.x + ry * right.y + rz * right.z) * inv;
        const sy = frame.cy - (rx * up.x + ry * up.y + rz * up.z) * inv;
        if (sx < -12 || sx > view.w + 12 || sy < -12 || sy > view.h + 12) continue;
        const size = Math.max(0.5, star.size * clamp(inv * 0.48, 0.3, 1.1));
        ctx.moveTo(sx + size, sy);
        ctx.arc(sx, sy, size, 0, TAU);
      }
      ctx.globalAlpha = originStarFade();
      ctx.fillStyle = `rgba(${r},${g},${b},0.42)`;
      ctx.fill();
    }

    for (let colorIndex = 0; colorIndex < starField.midDust.length; colorIndex += 1) {
      const group = starField.midDust[colorIndex];
      if (!group.length) continue;
      const [r, g, b] = STAR_PALETTE[colorIndex];
      ctx.beginPath();
      for (let i = 0; i < group.length; i += 1) {
        const star = group[i];
        const rx = star.x - pos.x;
        const ry = star.y - pos.y;
        const rz = star.z - pos.z;
        const z = rx * forward.x + ry * forward.y + rz * forward.z;
        if (z <= 4) continue;
        const inv = focal / z;
        const sx = frame.cx + (rx * right.x + ry * right.y + rz * right.z) * inv;
        const sy = frame.cy - (rx * up.x + ry * up.y + rz * up.z) * inv;
        if (sx < -14 || sx > view.w + 14 || sy < -14 || sy > view.h + 14) continue;
        const size = Math.max(0.55, star.size * clamp(inv * 0.5, 0.34, 1.2));
        ctx.moveTo(sx + size, sy);
        ctx.arc(sx, sy, size, 0, TAU);
      }
      ctx.globalAlpha = originStarFade();
      ctx.fillStyle = `rgba(${r},${g},${b},0.46)`;
      ctx.fill();
    }

    for (let colorIndex = 0; colorIndex < starField.dust.length; colorIndex += 1) {
      const group = starField.dust[colorIndex];
      if (!group.length) continue;
      const [r, g, b] = STAR_PALETTE[colorIndex];
      const groupFade = reduceMotion
        ? 0.82
        : 0.72 + Math.sin(now * 0.0002 + colorIndex * 2.1) * 0.08;
      ctx.beginPath();
      for (let i = 0; i < group.length; i += 1) {
        const star = group[i];
        const rx = star.x - pos.x;
        const ry = star.y - pos.y;
        const rz = star.z - pos.z;
        const z = rx * forward.x + ry * forward.y + rz * forward.z;
        if (z <= 4) continue;
        const inv = focal / z;
        const sx = frame.cx + (rx * right.x + ry * right.y + rz * right.z) * inv;
        const sy = frame.cy - (rx * up.x + ry * up.y + rz * up.z) * inv;
        if (sx < -16 || sx > view.w + 16 || sy < -16 || sy > view.h + 16) continue;
        const size = Math.max(0.35, star.size * clamp(inv * 0.52, 0.35, 1.5));
        ctx.moveTo(sx + size, sy);
        ctx.arc(sx, sy, size, 0, TAU);
      }
      ctx.globalAlpha = originStarFade();
      ctx.fillStyle = `rgba(${r},${g},${b},${groupFade})`;
      ctx.fill();
    }

    for (const star of starField.bright) {
      const rx = star.x - pos.x;
      const ry = star.y - pos.y;
      const rz = star.z - pos.z;
      const z = rx * forward.x + ry * forward.y + rz * forward.z;
      if (z <= 4) continue;
      const inv = focal / z;
      const sx = frame.cx + (rx * right.x + ry * right.y + rz * right.z) * inv;
      const sy = frame.cy - (rx * up.x + ry * up.y + rz * up.z) * inv;
      if (sx < -80 || sx > view.w + 80 || sy < -80 || sy > view.h + 80) continue;
      const twinkle = reduceMotion
        ? 0.9
        : 0.7 + Math.sin(now * 0.00042 * star.twinkle + star.phase) * 0.26;
      const size = Math.max(0.8, star.size * clamp(inv * 0.62, 0.5, 2.1));
      const glowSize = size * (star.flare ? 8.2 : 5.8);
      const sprite = starField.sprites[star.colorIndex];
      ctx.globalAlpha = star.alpha * twinkle * 0.92 * originStarFade();
      ctx.drawImage(sprite, sx - glowSize, sy - glowSize, glowSize * 2, glowSize * 2);
      if (star.flare) {
        ctx.globalAlpha = star.alpha * twinkle * 0.42 * originStarFade();
        const flareSize = 30 + star.size * 18;
        ctx.drawImage(
          starField.flareSprite,
          sx - flareSize,
          sy - flareSize,
          flareSize * 2,
          flareSize * 2
        );
      }
      ctx.globalAlpha = clamp(star.alpha * 0.82, 0.1, 0.8) * originStarFade();
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      const dot = Math.max(0.7, size * 0.36);
      ctx.fillRect(sx - dot / 2, sy - dot / 2, dot, dot);
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Photo assets
  // ---------------------------------------------------------------------------

  function extractHue(source) {
    const sample = makeCanvas(20, 20);
    const sctx = sample.getContext("2d", { willReadFrequently: true });
    try {
      sctx.drawImage(source, 0, 0, 20, 20);
      const data = sctx.getImageData(0, 0, 20, 20).data;
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 40) continue;
        const rr = data[i];
        const gg = data[i + 1];
        const bb = data[i + 2];
        if (rr * 0.299 + gg * 0.587 + bb * 0.114 < 12) continue;
        r += rr;
        g += gg;
        b += bb;
        count += 1;
      }
      if (!count) return 212;
      return rgbToHue(r / count, g / count, b / count);
    } catch (error) {
      return 212;
    }
  }

  function makeThumb(source) {
    const max = Math.max(source.width, source.height);
    const scale = Math.min(1, THUMB_EDGE / max);
    const thumb = makeCanvas(source.width * scale, source.height * scale);
    const tctx = thumb.getContext("2d");
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = "high";
    tctx.drawImage(source, 0, 0, thumb.width, thumb.height);
    return thumb;
  }

  function worldDimsFor(asset, maxEdge) {
    const aspect = asset.width / asset.height;
    if (aspect >= 1) {
      return { worldW: maxEdge, worldH: maxEdge / aspect };
    }
    return { worldH: maxEdge, worldW: maxEdge * aspect };
  }

  function createPhotoAsset(image, options) {
    const hue = extractHue(image);
    const thumb = makeThumb(image);
    let thumbURL = "";
    try {
      thumbURL = thumb.toDataURL("image/jpeg", 0.77);
    } catch (error) {
      thumbURL = "";
    }
    return {
      image,
      thumbURL,
      width: image.width,
      height: image.height,
      originalW: options.originalW || image.width,
      originalH: options.originalH || image.height,
      typeLabel: options.typeLabel || "PHOTO",
      title: options.title,
      timestamp: options.timestamp ?? null,
      hue: (hue + 360) % 360,
    };
  }

  async function decodePhotoFile(file) {
    let source;
    try {
      source = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch (error) {
      source = await createImageBitmap(file);
    }
    const width = source.width;
    const height = source.height;
    const scale = Math.min(1, PHOTO_EDGE / Math.max(width, height));
    const out = makeCanvas(width * scale, height * scale);
    const octx = out.getContext("2d");
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = "high";
    octx.drawImage(source, 0, 0, out.width, out.height);
    if (source.close) source.close();
    const typeLabel = (file.type.split("/")[1] || "PHOTO").toUpperCase().slice(0, 9);
    return createPhotoAsset(out, {
      title: prettyTitle(file.name),
      originalW: width,
      originalH: height,
      typeLabel,
      timestamp: file.lastModified || Date.now(),
    });
  }

  async function decodePhotoFileFallback(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, PHOTO_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
        const out = makeCanvas(image.naturalWidth * scale, image.naturalHeight * scale);
        const octx = out.getContext("2d");
        octx.imageSmoothingEnabled = true;
        octx.imageSmoothingQuality = "high";
        octx.drawImage(image, 0, 0, out.width, out.height);
        URL.revokeObjectURL(url);
        const typeLabel = (file.type.split("/")[1] || "PHOTO").toUpperCase().slice(0, 9);
        resolve(
          createPhotoAsset(out, {
            title: prettyTitle(file.name),
            originalW: image.naturalWidth,
            originalH: image.naturalHeight,
            typeLabel,
            timestamp: file.lastModified || Date.now(),
          })
        );
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("读取失败"));
      };
      image.src = url;
    });
  }

  function fileLooksLikeImage(file) {
    if (file.type && file.type.startsWith("image/")) return true;
    return /\.(jpe?g|png|webp|gif|avif|bmp|svg)$/i.test(file.name || "");
  }

  // ---------------------------------------------------------------------------
  // Galaxies and orbiting bodies
  // ---------------------------------------------------------------------------

  const GALAXY_HUES = [204, 278, 327, 38, 165, 12, 232, 300, 58];

  function makeStar(galaxy, index) {
    const hue = galaxy.hue;
    return {
      type: "star",
      id: nextId(),
      galaxy,
      photo: null,
      photoTexture: null,
      photoHue: hue,
      worldRadius: 86 + (index % 3) * 6,
      hue,
      seed: Math.random() * 1000,
      reveal: 0,
      lastReveal: 0,
      seen: false,
      glow: getGlowSprite(hue),
      flare: getFlareSprite(hue),
    };
  }

  function makeGalaxy(center, options = {}) {
    const index = state.galaxies.length;
    const name = options.name || nextGalaxyName();
    const hue = options.hue ?? GALAXY_HUES[index % GALAXY_HUES.length];
    const galaxy = {
      id: nextId(),
      name,
      center: { x: center.x, y: center.y, z: center.z },
      hue,
      seed: Math.random() * 10000,
      planets: [],
      maxOrbit: 0,
      birthAt: performance.now(),
    };
    galaxy.star = makeStar(galaxy, index);
    return galaxy;
  }

  function nextGalaxyName() {
    state.galaxySerial += 1;
    return `NGC ${pad3(state.galaxySerial)}`;
  }

  function makePlanet(asset, galaxy) {
    const dims = worldDimsFor(asset, 155);
    return {
      type: "planet",
      id: nextId(),
      galaxy,
      image: asset.image,
      planetTexture: makeSphereCoverTexture(asset.image, PLANET_TEXTURE_EDGE),
      thumbURL: asset.thumbURL,
      width: asset.width,
      height: asset.height,
      originalW: asset.originalW,
      originalH: asset.originalH,
      typeLabel: asset.typeLabel,
      title: asset.title,
      timestamp: asset.timestamp ?? null,
      hue: asset.hue,
      worldRadius: 24 + Math.random() * 9,
      moon: null,
      worldW: dims.worldW,
      worldH: dims.worldH,
      orbitR: 420,
      period: 48,
      angle:
        (galaxy.seed * 0.017 +
          galaxy.planets.length * 2.399963 +
          (Math.random() - 0.5) * 0.34) %
        TAU,
      inclination: 0,
      node: Math.random() * TAU,
      pos: { x: 0, y: 0, z: 0 },
      seed: Math.random() * 1000,
      reveal: 0,
      lastReveal: 0,
      seen: false,
      glow: getGlowSprite(asset.hue),
      flare: getFlareSprite(asset.hue),
    };
  }

  function setTheme(galaxy, asset) {
    const dims = worldDimsFor(asset, 260);
    galaxy.star.photo = {
      ...asset,
      worldW: dims.worldW,
      worldH: dims.worldH,
    };
    galaxy.star.photoTexture = makeSphereCoverTexture(
      asset.image,
      Math.min(STAR_SPHERE_EDGE, coverTextureSize(asset.image))
    );
    galaxy.star.photoHue = asset.hue;
    galaxy.star.seen = false;
  }

  function layoutOrbits(galaxy) {
    const n = galaxy.planets.length;
    let maxOrbit = 0;
    galaxy.planets.forEach((planet, i) => {
      const rand = mulberry32((planet.id * 9301 + galaxy.seed * 17) >>> 0);
      const t = n === 1 ? 0.6 : (i + 0.34 + rand() * 0.32) / n;
      const orbitR =
        MIN_PLANET_RADIUS + t * (MAX_PLANET_RADIUS - MIN_PLANET_RADIUS);
      planet.orbitR = orbitR;
      planet.period = 26 + t * 76 + (rand() - 0.5) * 13;
      planet.inclination = (rand() - 0.5) * 0.46;
      planet.node = rand() * TAU;
      planet.pos = orbitPosition(planet);
      maxOrbit = Math.max(maxOrbit, orbitR + 60);
    });
    galaxy.maxOrbit = maxOrbit;
  }

  function totalPhotoCount() {
    let count = 0;
    for (const galaxy of state.galaxies) {
      if (galaxy.star.photo) count += 1;
      count += galaxy.planets.length;
    }
    return count;
  }

  function totalPlanetCount() {
    return state.galaxies.reduce((n, galaxy) => n + galaxy.planets.length, 0);
  }


  // ---------------------------------------------------------------------------
  // Local gallery persistence (desktop)
  // ---------------------------------------------------------------------------

  const LOCAL_GALLERY_API = "/api/local-gallery";
  let localGalleryTimer = 0;
  let localGallerySaving = false;
  let localGalleryReady = false;
  let localLensRaf = 0;
  let localLensTimer = 0;
  let entrySparkleTimer = 0;

  function galleryPhotoData(asset) {
    if (!asset || !asset.image) return null;
    try {
      return {
        dataUrl: asset.image.toDataURL("image/jpeg", 0.86),
        width: asset.width,
        height: asset.height,
        originalW: asset.originalW || asset.width,
        originalH: asset.originalH || asset.height,
        typeLabel: asset.typeLabel || "PHOTO",
        title: asset.title || "",
        timestamp: asset.timestamp ?? null,
        hue: asset.hue ?? null,
      };
    } catch (error) {
      return null;
    }
  }

  function gallerySnapshot() {
    return {
      version: 1,
      savedAt: Date.now(),
      galaxySerial: state.galaxySerial,
      active: Math.max(0, state.galaxies.indexOf(state.activeGalaxy)),
      galaxies: state.galaxies.map((galaxy) => ({
        name: galaxy.name,
        center: { x: galaxy.center.x, y: galaxy.center.y, z: galaxy.center.z },
        hue: galaxy.hue,
        seed: galaxy.seed,
        star: {
          photo: galleryPhotoData(galaxy.star.photo),
          photoHue: galaxy.star.photoHue,
          seen: Boolean(galaxy.star.seen),
        },
        planets: galaxy.planets.map((planet) => ({
          photo: galleryPhotoData(planet),
          title: planet.title || "",
          timestamp: planet.timestamp ?? null,
          hue: planet.hue ?? null,
          worldRadius: planet.worldRadius,
          orbitR: planet.orbitR,
          period: planet.period,
          angle: planet.angle,
          inclination: planet.inclination,
          node: planet.node,
          seen: Boolean(planet.seen),
        })),
      })),
    };
  }

  async function saveLocalGalleryNow() {
    if (!localGalleryReady) return;
    if (localGallerySaving) return;
    localGallerySaving = true;
    try {
      const data = gallerySnapshot();
      await fetch(LOCAL_GALLERY_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data }),
      });
    } catch (error) {
      console.warn("local gallery save failed", error);
    } finally {
      localGallerySaving = false;
    }
  }

  function scheduleLocalGallerySave() {
    if (!localGalleryReady) return;
    window.clearTimeout(localGalleryTimer);
    localGalleryTimer = window.setTimeout(saveLocalGalleryNow, 420);
  }

  function loadLocalImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("image restore failed"));
      image.src = dataUrl;
    });
  }

  async function restorePhotoData(record) {
    if (!record || !record.dataUrl) return null;
    const image = await loadLocalImage(record.dataUrl);
    const width = image.naturalWidth || record.width;
    const height = image.naturalHeight || record.height;
    const scale = Math.min(1, PHOTO_EDGE / Math.max(width, height));
    const canvas = makeCanvas(width * scale, height * scale);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const asset = createPhotoAsset(canvas, {
      title: record.title || "PHOTO",
      originalW: record.originalW || width,
      originalH: record.originalH || height,
      typeLabel: record.typeLabel || "PHOTO",
      timestamp: record.timestamp ?? null,
    });
    if (record.hue !== null && record.hue !== undefined) asset.hue = record.hue;
    return asset;
  }

  async function restoreLocalGallery() {
    let payload;
    try {
      const response = await fetch(LOCAL_GALLERY_API, { cache: "no-store" });
      if (!response.ok) return "error";
      payload = await response.json();
    } catch (error) {
      return "error";
    }
    const data = payload && payload.data;
    if (!data || !Array.isArray(data.galaxies) || !data.galaxies.length) return "empty";
    try {
      const galaxies = [];
      for (const galaxyData of data.galaxies) {
        const galaxy = {
          id: nextId(),
          name: galaxyData.name || "NGC",
          center: {
            x: Number(galaxyData.center?.x) || 0,
            y: Number(galaxyData.center?.y) || 0,
            z: Number(galaxyData.center?.z) || 0,
          },
          hue: Number(galaxyData.hue) || 204,
          seed: Number(galaxyData.seed) || Math.random() * 10000,
          planets: [],
          maxOrbit: 0,
          birthAt: performance.now(),
        };
        galaxy.star = makeStar(galaxy, galaxies.length);
        if (galaxyData.star?.photo) {
          const asset = await restorePhotoData(galaxyData.star.photo);
          if (asset) {
            setTheme(galaxy, asset);
            galaxy.star.photoHue = galaxyData.star.photoHue ?? asset.hue;
          }
        }
        galaxy.star.seen = Boolean(galaxyData.star?.seen);
        for (const planetData of galaxyData.planets || []) {
          const asset = await restorePhotoData(planetData.photo);
          if (!asset) continue;
          const planet = makePlanet(asset, galaxy);
          planet.title = planetData.title || planet.title;
          planet.timestamp = planetData.timestamp ?? null;
          planet.worldRadius = Number(planetData.worldRadius) || planet.worldRadius;
          planet.orbitR = Number(planetData.orbitR) || planet.orbitR;
          planet.period = Number(planetData.period) || planet.period;
          planet.angle = Number(planetData.angle) || 0;
          planet.inclination = Number(planetData.inclination) || 0;
          planet.node = Number(planetData.node) || 0;
          planet.seen = Boolean(planetData.seen);
          planet.pos = orbitPosition(planet);
          galaxy.planets.push(planet);
          galaxy.maxOrbit = Math.max(galaxy.maxOrbit, planet.orbitR + 60);
        }
        galaxies.push(galaxy);
      }
      if (!galaxies.length) return "empty";
      state.galaxies = galaxies;
      state.galaxySerial = Number(data.galaxySerial) || galaxies.length;
      const activeIndex = Math.max(0, Math.min(galaxies.length - 1, Number(data.active) || 0));
      state.activeGalaxy = galaxies[activeIndex];
      state.viewMode = "overview";
      if (spreadGalaxiesApart()) {
        // persisted on the next normal save
      }
      return "restored";
    } catch (error) {
      console.warn("local gallery restore failed", error);
      return "error";
    }
  }

  let immersiveBusy = false;

  async function setImmersive(on) {
    if (immersiveBusy) return;
    immersiveBusy = true;
    // Hide the in-page header immediately; the native borderless switch
    // runs asynchronously and should not make the header flash.
    document.body.classList.toggle("is-immersive", Boolean(on));
    const topbar = document.querySelector(".topbar");
    if (topbar) topbar.style.display = on ? "none" : "";
    try {
      const response = await fetch("/api/immersive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ on: Boolean(on) }),
      });
      if (!response.ok) throw new Error("immersive switch failed");
      window.setTimeout(() => {
        window.dispatchEvent(new Event("resize"));
        if (!on) focusOverview();
      }, 260);
    } catch (error) {
      console.warn("immersive mode failed", error);
      showToast("全屏切换失败");
    } finally {
      immersiveBusy = false;
    }
  }

  window.addEventListener("keydown", (event) => {
    if (event.key === "F11") {
      event.preventDefault();
      setImmersive(!document.body.classList.contains("is-immersive"));
      return;
    }
    if (event.key === "Escape" && document.body.classList.contains("is-immersive")) {
      event.preventDefault();
      setImmersive(false);
    }
  }, { capture: true });

  window.toggleImmersive = () => {
    setImmersive(!document.body.classList.contains("is-immersive"));
  };
  const immersiveButton = document.getElementById("immersiveBtn");
  if (immersiveButton) {
    immersiveButton.addEventListener("click", () => {
      setImmersive(!document.body.classList.contains("is-immersive"));
    });
  }

  window.addEventListener("beforeunload", () => {
    if (!localGalleryReady) return;
    try {
      const blob = new Blob([JSON.stringify({ data: gallerySnapshot() })], {
        type: "application/json",
      });
      navigator.sendBeacon(LOCAL_GALLERY_API, blob);
    } catch (error) {
      // Ignore.
    }
  });

  function makeInitialGalaxy() {
    const galaxy = makeGalaxy(
      { x: 0, y: 0, z: 0 },
      { name: "星屿", hue: 204 }
    );
    state.galaxies.push(galaxy);
    state.activeGalaxy = galaxy;
    return galaxy;
  }

  function galaxyOrbitReach(galaxy) {
    return Math.max(0, Number(galaxy?.maxOrbit) || 0);
  }

  function requiredGalaxyDistance(a, b, future = false) {
    const potential = MAX_PLANET_RADIUS + 60;
    const ra = a ? (future ? Math.max(galaxyOrbitReach(a), potential) : galaxyOrbitReach(a)) : potential;
    const rb = b ? (future ? Math.max(galaxyOrbitReach(b), potential) : galaxyOrbitReach(b)) : potential;
    return Math.max(GALAXY_GAP, ra + rb + 520);
  }

  function spreadGalaxiesApart() {
    if (state.galaxies.length < 2) return false;
    let moved = false;
    for (let pass = 0; pass < 6; pass += 1) {
      let changed = false;
      for (let i = 0; i < state.galaxies.length; i += 1) {
        for (let j = 0; j < i; j += 1) {
          const a = state.galaxies[j];
          const b = state.galaxies[i];
          let dx = b.center.x - a.center.x;
          let dy = b.center.y - a.center.y;
          let dz = b.center.z - a.center.z;
          let len = Math.hypot(dx, dy, dz);
          const need = requiredGalaxyDistance(a, b);
          if (len >= need) continue;
          if (len < 1) {
            const angle = (i + 1) * 2.399963 + (pass + 1) * 0.7;
            dx = Math.cos(angle); dy = 0.18; dz = Math.sin(angle);
            len = Math.hypot(dx, dy, dz);
          }
          const push = need - len + 40;
          b.center.x += (dx / len) * push;
          b.center.y += (dy / len) * push;
          b.center.z += (dz / len) * push;
          moved = true; changed = true;
        }
      }
      if (!changed) break;
    }
    return moved;
  }

  function ensureGalaxySeparation(point) {
    let candidate = { x: point.x, y: point.y, z: point.z };
    for (let attempt = 0; attempt < 12; attempt += 1) {
      let nearest = null;
      let nearestDistance = Infinity;
      for (const galaxy of state.galaxies) {
        const d = distance3(candidate, galaxy.center);
        if (d < nearestDistance) {
          nearestDistance = d;
          nearest = galaxy;
        }
      }
      if (!nearest) break;
      const need = requiredGalaxyDistance(nearest, null, true);
      if (nearestDistance >= need) break;
      let dx = candidate.x - nearest.center.x;
      let dy = candidate.y - nearest.center.y;
      let dz = candidate.z - nearest.center.z;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1) {
        const angle = Math.random() * TAU;
        dx = Math.cos(angle); dy = 0.22; dz = Math.sin(angle);
      } else { dx /= len; dy /= len; dz /= len; }
      candidate = {
        x: nearest.center.x + dx * (need + 48),
        y: nearest.center.y + dy * (need + 48),
        z: nearest.center.z + dz * (need + 48),
      };
    }
    return candidate;
  }

  function proposeGalaxyCenter(screenX, screenY) {
    const ray = cameraRay(screenX, screenY);
    const fieldCenter = overviewCenter();
    const planeDepth =
      (fieldCenter.x - ray.origin.x) * ray.forward.x +
      (fieldCenter.y - ray.origin.y) * ray.forward.y +
      (fieldCenter.z - ray.origin.z) * ray.forward.z;
    const denom =
      ray.direction.x * ray.forward.x +
      ray.direction.y * ray.forward.y +
      ray.direction.z * ray.forward.z;
    let t =
      Math.abs(denom) > 0.05
        ? planeDepth / denom
        : Math.max(2400, cam.dist * 0.9);
    if (!Number.isFinite(t) || t < 900) {
      t = Math.max(2400, cam.dist * 0.9);
    }
    let candidate = {
      x: ray.origin.x + ray.direction.x * t,
      y: ray.origin.y + ray.direction.y * t,
      z: ray.origin.z + ray.direction.z * t,
    };
    candidate = ensureGalaxySeparation(candidate);
    const rel = {
      x: candidate.x - ray.origin.x,
      y: candidate.y - ray.origin.y,
      z: candidate.z - ray.origin.z,
    };
    const depth =
      rel.x * ray.forward.x + rel.y * ray.forward.y + rel.z * ray.forward.z;
    if (depth < 900) {
      candidate.x += ray.forward.x * 900;
      candidate.y += ray.forward.y * 900;
      candidate.z += ray.forward.z * 900;
    }
    return candidate;
  }

  function proposeGalaxyNearActive() {
    if (!state.activeGalaxy) return { x: 0, y: 0, z: 0 };
    const center = overviewCenter();
    const angle =
      state.activeGalaxy.seed * 0.013 + state.galaxies.length * 2.399;
    const radius = Math.max(
      GALAXY_GAP,
      overviewExtent() / 1.08 + 900
    );
    let candidate = {
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle * 0.7) * radius * 0.22,
      z: center.z + Math.sin(angle) * radius,
    };
    candidate = ensureGalaxySeparation(candidate);
    return candidate;
  }

  // ---------------------------------------------------------------------------
  // UI: status, caption, index
  // ---------------------------------------------------------------------------

  let toastTimer = 0;
  let clearArmed = false;
  let clearTimer = 0;

  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      dom.toast.classList.remove("is-visible");
    }, 3200);
  }

  function showLoading(text, progress = 0) {
    dom.loading.hidden = false;
    dom.loadingText.textContent = text;
    dom.loadingBar.style.width = `${clamp(progress, 0, 1) * 100}%`;
  }

  function setLoadingProgress(progress, text) {
    dom.loadingBar.style.width = `${clamp(progress, 0, 1) * 100}%`;
    if (text) dom.loadingText.textContent = text;
  }

  function hideLoading() {
    dom.loading.hidden = true;
    dom.loadingBar.style.width = "0%";
  }

  function updateDataUI() {
    const active = state.activeGalaxy;
    dom.countBadge.textContent = String(state.galaxies.length);
    dom.autoBtn.classList.toggle("is-off", !state.auto);
    dom.autoBtn.setAttribute("aria-pressed", String(state.auto));
    dom.infoBtn.hidden = state.viewMode === "overview";
    dom.infoBtn.classList.toggle("is-off", !state.showInfo);
    dom.infoBtn.setAttribute("aria-pressed", String(state.showInfo));
    const infoLabel = state.showInfo ? "隐藏行星信息" : "显示行星信息";
    dom.infoBtn.setAttribute("aria-label", infoLabel);
    dom.infoBtn.title = infoLabel;
    if (state.viewMode === "overview") {
      const parts = [
        `${state.galaxies.length} 个星系`,
        `${totalPlanetCount()} 颗行星`,
      ];
      if (active) parts.push(`当前 ${active.name}`);
      dom.sceneStatus.textContent = parts.join(" · ");
    } else if (active) {
      const planets = active.planets.length;
      const parts = [`${active.name}`, `${planets} 颗行星`];
      if (state.galaxies.length > 1) parts.push(`${state.galaxies.length} 个星系`);
      dom.sceneStatus.textContent = parts.join(" · ");
    } else {
      dom.sceneStatus.textContent = "星图";
    }
    if (active) {
      const addLabel = `添加照片到 ${active.name}`;
      dom.addBtn.setAttribute("aria-label", addLabel);
      dom.addBtn.title = addLabel;
    }
    dom.indexCount.textContent = `${state.galaxies.length} 个星系 · ${totalPlanetCount()} 颗行星`;
    syncClearButton();
  }

  function updateCaption() {
    const body = state.selected;
    if (!body) {
      dom.caption.classList.remove("is-visible");
      return;
    }
    const galaxy = body.galaxy;
    dom.caption.classList.toggle("is-star", body.type === "star");
    let timestamp;
    if (body.type === "star") {
      const photo = body.photo;
      timestamp = photo.timestamp;
      dom.capNo.textContent = `${galaxy.name} · 恒星`;
      dom.capTitle.textContent = photo.title || galaxy.name;
      dom.capMeta.textContent = `主题相片 · ${photo.originalW} × ${photo.originalH} · ${photo.typeLabel}`;
      dom.capCounter.textContent = "主题";
    } else {
      const index = galaxy.planets.indexOf(body);
      timestamp = body.timestamp;
      dom.capNo.textContent = `${galaxy.name} · 行星 ${pad2(index + 1)}`;
      dom.capTitle.textContent = body.title;
      dom.capMeta.textContent = `${body.originalW} × ${body.originalH} · ${body.typeLabel} · 周期 ${Math.round(body.period)} 秒`;
      dom.capCounter.textContent = `${index + 1} / ${galaxy.planets.length}`;
    }
    const timeLabel = formatTimestamp(timestamp);
    dom.capTime.textContent = timeLabel;
    dom.capTime.hidden = !timeLabel;
    dom.capMoon.hidden = !(
      body.type === "planet" && Boolean(body.moon?.text)
    );
    dom.caption.classList.add("is-visible");
    state.lastUiPct = -1;
  }

  function setInfoVisible(value) {
    state.showInfo = Boolean(value);
    persistInfoPreference(state.showInfo);
    updateDataUI();
    showToast(state.showInfo ? "星系标注已显示" : "星系标注已隐藏");
  }

  function openMoonNote(planet) {
    const moon = planet?.moon;
    if (!moon?.text) return;
    const index = planet.galaxy.planets.indexOf(planet);
    state.moonNotePlanet = planet;
    window.clearTimeout(toastTimer);
    dom.toast.classList.remove("is-visible");
    dom.moonNoteTitle.textContent = planet.title || "未命名行星";
    const moonPeriod = Number.isFinite(moon.period)
      ? moon.period
      : moonPeriodFor(planet);
    dom.moonNoteMeta.textContent = `${planet.galaxy.name} · 行星 ${pad2(
      Math.max(0, index) + 1
    )} · 卫星周期 ${Math.round(moonPeriod)} 秒`;
    dom.moonNoteText.textContent = moon.text;
    dom.moonNoteText.scrollTop = 0;
    dom.moonNote.classList.add("is-visible");
    dom.moonNote.setAttribute("aria-hidden", "false");
  }

  function closeMoonNote() {
    if (!state.moonNotePlanet) return;
    state.moonNotePlanet = null;
    dom.moonNote.classList.remove("is-visible");
    dom.moonNote.setAttribute("aria-hidden", "true");
  }

  function resetEditDelete() {
    editDeleteArmed = false;
    window.clearTimeout(editDeleteTimer);
    if (!dom.deletePhotoBtn) return;
    dom.deletePhotoBtn.textContent = dom.deletePhotoBtn.dataset.idle || "删除";
    dom.deletePhotoBtn.classList.remove("is-armed");
  }

  function openPhotoEditor() {
    const body = state.selected;
    if (!body) return;
    if (state.remoteSession) {
      showToast("远程相册只读，不能编辑");
      return;
    }
    const photo = body.type === "planet" ? body : body.photo;
    if (!photo) return;

    const isPlanet = body.type === "planet";
    state.editOpen = true;
    state.editBody = body;
    dom.editTitle.textContent = isPlanet ? "行星信息" : "恒星信息";
    dom.editNameLabel.textContent = isPlanet ? "名称" : "封面名称";
    dom.editName.value = (isPlanet ? body.title : photo.title) || "";
    dom.galaxyNameField.hidden = isPlanet;
    dom.editGalaxyName.value = isPlanet ? "" : body.galaxy.name;
    dom.editTime.value = photo.timestamp
      ? toDateTimeInput(photo.timestamp)
      : "";
    dom.moonField.hidden = !isPlanet;
    dom.editMoon.value = isPlanet ? body.moon?.text || "" : "";
    dom.editNote.textContent = isPlanet
      ? "名称与时间会出现在星系的标注里；关闭标注后，只在照片信息中显示。"
      : "星系名称会更新画面中的恒星标题；封面名称只修改主题相片本身。";
    dom.deletePhotoBtn.dataset.idle = isPlanet
      ? "删除行星"
      : "移除主题照片";
    resetEditDelete();
    dom.editPanel.classList.add("is-open");
    dom.editPanel.setAttribute("aria-hidden", "false");
    document.body.classList.add("is-editing");
    const focusTarget = isPlanet ? dom.editName : dom.editGalaxyName;
    window.setTimeout(() => focusTarget.focus({ preventScroll: true }), 60);
  }

  function closePhotoEditor(options = {}) {
    if (!state.editOpen) return;
    state.editOpen = false;
    state.editBody = null;
    resetEditDelete();
    dom.editPanel.classList.remove("is-open");
    dom.editPanel.setAttribute("aria-hidden", "true");
    document.body.classList.remove("is-editing");
    if (options.restoreFocus !== false && state.selected) {
      dom.capEdit.focus({ preventScroll: true });
    }
  }

  function savePhotoEdits(event) {
    if (event) event.preventDefault();
    if (state.remoteSession) {
      showToast("远程相册只读");
      closePhotoEditor({ restoreFocus: false });
      return;
    }
    const body = state.editBody;
    if (!body) {
      showToast("没有可保存的影像信息");
      closePhotoEditor({ restoreFocus: false });
      return;
    }
    const photo = body.type === "planet" ? body : body.photo;
    if (!photo) return;
    const fallback = body.type === "planet" ? "未命名行星" : "未命名恒星";
    const name = dom.editName.value.trim().slice(0, 46) || fallback;
    const timestamp = parseDateTimeInput(dom.editTime.value);
    let message = "影像信息已更新";
    let galaxyRenamed = false;
    let hadMoon = false;
    let previousMoonText = "";

    if (body.type === "planet") {
      hadMoon = Boolean(body.moon?.text);
      previousMoonText = body.moon?.text || "";
      body.title = name;
      body.timestamp = timestamp;
      const moonText = dom.editMoon.value.trim().slice(0, 240);
      if (moonText) {
        if (body.moon) {
          body.moon.text = moonText;
          if (!Number.isFinite(body.moon.period)) {
            body.moon.period = moonPeriodFor(body);
          }
          if (!Number.isFinite(body.moon.phase)) {
            body.moon.phase = moonPhaseFor(body);
          }
        } else {
          body.moon = {
            text: moonText,
            phase: moonPhaseFor(body),
            period: moonPeriodFor(body),
          };
        }
      } else {
        body.moon = null;
        if (state.moonNotePlanet === body) closeMoonNote();
      }
      const hasMoon = Boolean(body.moon?.text);
      if (!hadMoon && hasMoon) {
        message = "卫星记录已添加 · 返回星系可见星点";
      } else if (hadMoon && !hasMoon) {
        message = "卫星记录已移除";
      } else if (hasMoon && body.moon.text !== previousMoonText) {
        message = "卫星记录已更新";
      }
    } else {
      photo.title = name;
      photo.timestamp = timestamp;
      const nextGalaxyName = dom.editGalaxyName.value
        .trim()
        .slice(0, 24);
      if (nextGalaxyName && nextGalaxyName !== body.galaxy.name) {
        body.galaxy.name = nextGalaxyName;
        galaxyRenamed = true;
        message = "星系名称已更新";
      }
    }
    updateCaption();
    updateDataUI();
    buildIndex();
    scheduleLocalGallerySave();
    showToast(message);
    closePhotoEditor();
  }

  function armOrDeleteEditedPhoto() {
    if (!state.editBody) return;
    if (editDeleteArmed) {
      deleteEditedPhoto();
      return;
    }
    editDeleteArmed = true;
    dom.deletePhotoBtn.textContent = "再点一次确认";
    dom.deletePhotoBtn.classList.add("is-armed");
    window.clearTimeout(editDeleteTimer);
    editDeleteTimer = window.setTimeout(resetEditDelete, 3200);
  }

  function deleteEditedPhoto() {
    const body = state.editBody;
    if (!body) return;
    if (state.remoteSession) {
      showToast("远程相册只读");
      return;
    }
    const galaxy = body.galaxy;
    if (body.type === "planet") {
      const index = galaxy.planets.indexOf(body);
      if (index >= 0) galaxy.planets.splice(index, 1);
      layoutOrbits(galaxy);
    } else {
      body.photo = null;
      body.photoTexture = null;
      body.photoHue = body.hue;
      body.reveal = 0;
      body.lastReveal = 0;
      body.seen = false;
    }
    state.selected = null;
    state.selectedReveal = 0;
    state.selectedCardBounds = null;
    state.hover = null;
    document.body.classList.remove("is-focused");
    document.body.classList.remove("is-hovering");
    dom.caption.classList.remove("is-visible");
    closePhotoEditor({ restoreFocus: false });
    focusGalaxy(galaxy);
    updateDataUI();
    buildIndex();
    scheduleLocalGallerySave();
    showToast(body.type === "planet" ? "行星已删除" : "主题照片已移除");
  }

  function beginPhotoReplace() {
    const body = state.editBody;
    if (!body) return;
    if (state.remoteSession) {
      showToast("远程相册只读，不能更换照片");
      return;
    }
    state.pendingReplaceBody = body;
    closePhotoEditor({ restoreFocus: false });
    dom.replaceInput.value = "";
    dom.replaceInput.click();
  }

  async function replacePhotoForBody(body, file) {
    if (!body || !file) return;
    const photo = body.type === "planet" ? body : body.photo;
    if (!photo) return;
    state.loading = true;
    showLoading("正在更换照片…", 0.16);
    try {
      let asset;
      try {
        asset = await decodePhotoFile(file);
      } catch (error) {
        asset = await decodePhotoFallback(file);
      }
      setLoadingProgress(0.72, "正在重新入轨…");
      if (body.type === "planet") {
        const dims = worldDimsFor(asset, 155);
        Object.assign(body, {
          image: asset.image,
          planetTexture: makeSphereCoverTexture(asset.image, PLANET_TEXTURE_EDGE),
          thumbURL: asset.thumbURL,
          width: asset.width,
          height: asset.height,
          originalW: asset.originalW,
          originalH: asset.originalH,
          typeLabel: asset.typeLabel,
          hue: asset.hue,
          worldW: dims.worldW,
          worldH: dims.worldH,
          glow: getGlowSprite(asset.hue),
          flare: getFlareSprite(asset.hue),
          seen: false,
        });
      } else {
        const dims = worldDimsFor(asset, 260);
        Object.assign(photo, {
          image: asset.image,
          thumbURL: asset.thumbURL,
          width: asset.width,
          height: asset.height,
          originalW: asset.originalW,
          originalH: asset.originalH,
          typeLabel: asset.typeLabel,
          hue: asset.hue,
          worldW: dims.worldW,
          worldH: dims.worldH,
        });
        body.photoTexture = makeSphereCoverTexture(
          asset.image,
          Math.min(STAR_SPHERE_EDGE, coverTextureSize(asset.image))
        );
        body.photoHue = asset.hue;
        body.seen = false;
      }
      if (state.selected === body) {
        const updatedPhoto = body.type === "planet" ? body : body.photo;
        const fit = fitDistance(updatedPhoto);
        const bounds = zoomBounds(body);
        cam.distT = clamp(fit * 1.05, bounds.min, bounds.max);
        cam.autoHoldUntil = performance.now() + 1600;
      }
      updateCaption();
      buildIndex();
      updateDataUI();
      scheduleLocalGallerySave();
      showToast("照片已更换");
    } catch (error) {
      showToast("这张图片无法读取，请换一张");
    } finally {
      state.loading = false;
      state.pendingReplaceBody = null;
      dom.replaceInput.value = "";
      hideLoading();
    }
  }

  function markSeen(body) {
    if (!body || body.seen) return;
    body.seen = true;
    if (state.indexOpen) {
      const card = dom.indexBody.querySelector(
        `[data-body-id="${body.id}"]`
      );
      if (card) {
        const meta = card.querySelector(".body-meta");
        if (meta && !meta.querySelector(".seen-dot")) {
          const dot = document.createElement("i");
          dot.className = "seen-dot";
          meta.appendChild(dot);
        }
      }
    }
  }

  function syncClearButton() {
    if (!dom.clearAll) return;
    const hasContent =
      state.galaxies.length > 1 ||
      (state.activeGalaxy &&
        (state.activeGalaxy.star.photo || state.activeGalaxy.planets.length > 0));
    dom.clearAll.textContent = clearArmed ? "再点一次" : "清空星图";
    dom.clearAll.classList.toggle("is-armed", clearArmed);
    dom.clearAll.disabled = !hasContent;
    dom.clearAll.style.opacity = hasContent ? "" : "0.35";
  }

  function bodyName(body) {
    if (!body) return "";
    if (body.type === "star") return body.photo ? body.photo.title : body.galaxy.name;
    return body.title;
  }

  function buildIndex() {
    dom.indexBody.innerHTML = "";
    const fragment = document.createDocumentFragment();

    state.galaxies.forEach((galaxy) => {
      const group = document.createElement("section");
      group.className = "galaxy-group";
      group.dataset.galaxyId = String(galaxy.id);
      if (galaxy === state.activeGalaxy) group.classList.add("is-active");

      const head = document.createElement("button");
      head.type = "button";
      head.className = "galaxy-head";
      head.dataset.galaxyId = String(galaxy.id);
      head.innerHTML = `<span class="galaxy-mark" aria-hidden="true"></span>`;
      const names = document.createElement("span");
      names.className = "galaxy-names";
      const title = document.createElement("span");
      title.className = "galaxy-title";
      title.textContent = galaxy.name;
      const sub = document.createElement("span");
      sub.className = "galaxy-sub";
      sub.textContent = `${galaxy.star.photo ? "主题恒星" : "标题恒星"} · ${galaxy.planets.length} 颗行星`;
      names.appendChild(title);
      names.appendChild(sub);
      const enter = document.createElement("span");
      enter.className = "galaxy-enter";
      enter.textContent = "进入星系";
      head.appendChild(names);
      head.appendChild(enter);
      group.appendChild(head);

      const bodies = document.createElement("div");
      bodies.className = "galaxy-bodies";

      const starCard = document.createElement("button");
      starCard.type = "button";
      starCard.className = "body-card star-card";
      starCard.dataset.bodyId = String(galaxy.star.id);
      starCard.dataset.bodyType = "star";
      starCard.dataset.galaxyId = String(galaxy.id);
      if (galaxy.star === state.selected) starCard.classList.add("is-active");
      const starThumb = document.createElement("span");
      starThumb.className = "body-thumb-wrap";
      if (galaxy.star.photo) {
        const img = document.createElement("img");
        img.className = "body-thumb";
        img.alt = "";
        img.src = galaxy.star.photo.thumbURL;
        starThumb.appendChild(img);
      } else {
        const art = document.createElement("span");
        art.className = "star-card-art";
        art.innerHTML = "<span>✦</span>";
        starThumb.appendChild(art);
      }
      const starMeta = document.createElement("span");
      starMeta.className = "body-meta";
      const starTag = document.createElement("span");
      starTag.className = "body-tag";
      starTag.textContent = "恒星";
      const starName = document.createElement("span");
      starName.className = "body-name";
      starName.textContent = bodyName(galaxy.star);
      starMeta.appendChild(starTag);
      starMeta.appendChild(starName);
      if (galaxy.star.seen) {
        const dot = document.createElement("i");
        dot.className = "seen-dot";
        starMeta.appendChild(dot);
      }
      starCard.appendChild(starThumb);
      starCard.appendChild(starMeta);
      bodies.appendChild(starCard);

      galaxy.planets.forEach((planet, index) => {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "body-card";
        if (planet === state.selected) card.classList.add("is-active");
        card.dataset.bodyId = String(planet.id);
        card.dataset.bodyType = "planet";
        card.dataset.galaxyId = String(galaxy.id);
        card.style.animationDelay = `${Math.min(index * 22, 240)}ms`;
        const thumb = document.createElement("span");
        thumb.className = "body-thumb-wrap";
        const img = document.createElement("img");
        img.className = "body-thumb";
        img.alt = "";
        img.src = planet.thumbURL;
        thumb.appendChild(img);
        const meta = document.createElement("span");
        meta.className = "body-meta";
        const tag = document.createElement("span");
        tag.className = "body-tag";
        tag.textContent = `行星 ${pad2(index + 1)}`;
        const name = document.createElement("span");
        name.className = "body-name";
        name.textContent = planet.title;
        meta.appendChild(tag);
        meta.appendChild(name);
        if (planet.seen) {
          const dot = document.createElement("i");
          dot.className = "seen-dot";
          meta.appendChild(dot);
        }
        card.appendChild(thumb);
        card.appendChild(meta);
        bodies.appendChild(card);
      });

      group.appendChild(bodies);
      fragment.appendChild(group);
    });

    dom.indexBody.appendChild(fragment);
    dom.indexCount.textContent = `${state.galaxies.length} 个星系 · ${totalPlanetCount()} 颗行星`;
  }

  function updateIndexSelection() {
    if (!state.indexOpen) return;
    dom.indexBody.querySelectorAll(".galaxy-group").forEach((group) => {
      group.classList.toggle(
        "is-active",
        Number(group.dataset.galaxyId) === state.activeGalaxy?.id
      );
    });
    dom.indexBody.querySelectorAll(".body-card").forEach((card) => {
      const isSelected =
        state.selected && Number(card.dataset.bodyId) === state.selected.id;
      card.classList.toggle("is-active", Boolean(isSelected));
    });
  }

  function openIndex() {
    if (state.remoteSession) {
      showToast("远程相册只读，不能打开本地索引");
      return;
    }
    if (state.indexOpen) return;
    closeMoonNote();
    buildIndex();
    state.indexOpen = true;
    dom.indexPanel.classList.add("is-open");
    dom.indexPanel.setAttribute("aria-hidden", "false");
    window.requestAnimationFrame(() => {
      const active = dom.indexBody.querySelector(".galaxy-group.is-active");
      if (active) active.scrollIntoView({ block: "nearest" });
    });
    window.setTimeout(() => dom.closeIndex.focus({ preventScroll: true }), 80);
  }

  function closeIndex() {
    if (!state.indexOpen) return;
    state.indexOpen = false;
    dom.indexPanel.classList.remove("is-open");
    dom.indexPanel.setAttribute("aria-hidden", "true");
    dom.indexBtn.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------------------
  // Camera actions and selection
  // ---------------------------------------------------------------------------

  function focusOverview(options = {}) {
    cam.entrance = null;
    closeMoonNote();
    state.moonHoverPlanet = null;
    state.viewMode = "overview";
    state.userZoomed = false;
    state.zoomLockUntil = 0;
    state.selected = null;
    state.selectedReveal = 0;
    state.centeredPlanet = null;
    state.centeredFromOverview = false;
    state.selectedCardBounds = null;
    document.body.classList.remove("is-focused");
    document.body.classList.remove("is-hovering");
    dom.caption.classList.remove("is-visible");
    const center = overviewCenter();
    const target = options.distance ?? overviewDistance();
    const bounds = zoomBounds(null);
    cam.targetT = { ...center };
    cam.distT = clamp(target, bounds.min, bounds.max);
    cam.velYaw = 0;
    cam.velPitch = 0;
    cam.autoHoldUntil = performance.now() + 1200;
    if (options.instant) {
      cam.target = { ...center };
      cam.dist = options.startDistance ?? cam.distT;
    }
    updateDataUI();
    updateIndexSelection();
  }

  function focusGalaxy(galaxy, options = {}) {
    const wasOverview = state.viewMode === "overview";
    cam.entrance = null;
    if (!galaxy) return;
    closeMoonNote();
    state.moonHoverPlanet = null;
    state.viewMode = "galaxy";
    state.activeGalaxy = galaxy;
    state.selected = null;
    state.selectedReveal = 0;
    state.centeredPlanet = null;
    state.centeredFromOverview = false;
    state.selectedCardBounds = null;
    document.body.classList.remove("is-focused");
    dom.caption.classList.remove("is-visible");
    const target = options.distance ?? systemViewDistance(galaxy);
    const bounds = zoomBounds(null);
    cam.targetT = { x: galaxy.center.x, y: galaxy.center.y, z: galaxy.center.z };
    cam.distT = clamp(target, bounds.min, bounds.max);
    cam.velYaw = 0;
    cam.velPitch = 0;
    cam.autoHoldUntil = performance.now() + 1200;
    if (options.instant) {
      cam.target = { ...galaxy.center };
      cam.dist = options.startDistance ?? cam.distT;
    } else if (wasOverview && !document.body.classList.contains("is-remote")) {
      startLocalGalaxyEntrance(target);
    }
    updateDataUI();
    updateIndexSelection();
  }

  function burstEntrySparkles() {
    let layer = document.getElementById("entrySparkles");
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "entrySparkles";
      layer.className = "entry-sparkles";
      layer.setAttribute("aria-hidden", "true");
      document.body.appendChild(layer);
    }
    layer.innerHTML = "";
    const count = window.innerWidth < 760 ? 10 : 18;
    for (let i = 0; i < count; i += 1) {
      const spark = document.createElement("i");
      spark.className = "entry-spark";
      const angle = (i / count) * TAU + Math.random() * 0.7;
      const distance = 28 + Math.random() * 110;
      spark.style.setProperty("--x", `${8 + Math.random() * 84}%`);
      spark.style.setProperty("--y", `${10 + Math.random() * 80}%`);
      spark.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
      spark.style.setProperty("--dy", `${Math.sin(angle) * distance}px`);
      spark.style.setProperty("--size", `${3 + Math.random() * 5}px`);
      spark.style.setProperty(
        "--hue",
        `${Math.random() < 0.72 ? 190 + Math.random() * 35 : 42 + Math.random() * 18}`
      );
      spark.style.setProperty("--delay", `${Math.random() * 240}ms`);
      layer.appendChild(spark);
    }
    layer.classList.remove("is-active");
    void layer.offsetWidth;
    layer.classList.add("is-active");
    window.clearTimeout(entrySparkleTimer);
    entrySparkleTimer = window.setTimeout(() => {
      layer.classList.remove("is-active");
      layer.innerHTML = "";
    }, 1400);
  }

  function startLocalGalaxyEntrance(target) {
    const bounds = zoomBounds(null);
    const startDistance = clamp(Math.max(cam.dist, target * 2.4), bounds.min, bounds.max);
    cam.dist = startDistance;
    cam.distT = clamp(target, bounds.min, bounds.max);
    cam.entrance = {
      from: startDistance,
      to: cam.distT,
      start: performance.now(),
      duration: 1800,
      ease: "out",
    };
    cam.velYaw = 0;
    cam.velPitch = 0;
    cam.autoHoldUntil = performance.now() + 2600;
    ensureWarpLensMap();
    document.body.classList.add("is-scene-lensing");
    burstEntrySparkles();
    dom.blackholeDisplace.setAttribute("scale", "1200");
    window.cancelAnimationFrame(localLensRaf);
    window.clearTimeout(localLensTimer);
    const started = performance.now();
    const animate = (now) => {
      const t = clamp((now - started) / 1800, 0, 1);
      const release = 1 - Math.pow(1 - t, 3);
      dom.blackholeDisplace.setAttribute(
        "scale",
        (1200 * (1 - release)).toFixed(1)
      );
      if (t < 1) localLensRaf = window.requestAnimationFrame(animate);
    };
    localLensRaf = window.requestAnimationFrame(animate);
    localLensTimer = window.setTimeout(() => {
      dom.blackholeDisplace.setAttribute("scale", "0");
      document.body.classList.remove("is-scene-lensing");
    }, 1900);
  }

  function planetFocusDistance(planet) {
    const bounds = zoomBounds(null);
    // Keep enough of the surrounding system in frame that the other planets
    // remain visible; this is a "center the planet" step, not a macro close-up.
    const base = systemViewDistance(planet.galaxy);
    return clamp(base * 0.72, bounds.min, bounds.max);
  }

  function planetVisibilityFor(planet) {
    if (
      state.centeredPlanet &&
      planet.galaxy === state.centeredPlanet.galaxy
    ) {
      return 1;
    }
    return planetSceneVisibility(planet.galaxy);
  }

  function centerPlanet(planet) {
    if (!planet) return;
    closeMoonNote();
    state.moonHoverPlanet = null;
    const fromOverview = state.centeredPlanet
      ? state.centeredFromOverview
      : state.viewMode === "overview";
    state.viewMode = "galaxy";
    state.activeGalaxy = planet.galaxy;
    state.selected = null;
    state.selectedReveal = 0;
    state.selectedCardBounds = null;
    state.centeredPlanet = planet;
    state.centeredFromOverview = fromOverview;
    state.hover = null;
    document.body.classList.remove("is-focused");
    document.body.classList.remove("is-hovering");
    dom.caption.classList.remove("is-visible");
    cam.target = { x: planet.pos.x, y: planet.pos.y, z: planet.pos.z };
    cam.targetT = { x: planet.pos.x, y: planet.pos.y, z: planet.pos.z };
    cam.distT = planetFocusDistance(planet);
    cam.velYaw = 0;
    cam.velPitch = 0;
    cam.autoHoldUntil = performance.now() + 2200;
    frame.cx = view.w / 2;
    frame.cy = view.h / 2;
    updateDataUI();
    updateIndexSelection();
    showToast("行星已居中 · 再次点击查看照片");
  }

  function selectPlanet(planet, options = {}) {
    if (!planet) return;
    closeMoonNote();
    state.moonHoverPlanet = null;
    state.centeredPlanet = null;
    state.centeredFromOverview = false;
    const wasSelected = state.selected === planet;
    if (!wasSelected) {
      planet.lastReveal = 0;
      planet.lastBurst = 0;
      planet.reveal = 0;
      planet.enteredAt = performance.now();
    }
    state.viewMode = "body";
    state.activeGalaxy = planet.galaxy;
    state.selected = planet;
    state.hover = null;
    state.selectedCardBounds = null;
    document.body.classList.add("is-focused");
    document.body.classList.remove("is-hovering");
    cam.targetT = { x: planet.pos.x, y: planet.pos.y, z: planet.pos.z };
    const fit = fitDistance(planet);
    const bounds = zoomBounds(planet);
    cam.distT = clamp(fit * 1.05, bounds.min, bounds.max);
    cam.velYaw = 0;
    cam.velPitch = 0;
    cam.autoHoldUntil = performance.now() + 3400;
    updateCaption();
    updateDataUI();
    updateIndexSelection();
  }

  function selectStar(star, options = {}) {
    if (!star || !star.photo) return;
    closeMoonNote();
    state.moonHoverPlanet = null;
    state.centeredPlanet = null;
    state.centeredFromOverview = false;
    const wasSelected = state.selected === star;
    if (!wasSelected) {
      star.lastReveal = 0;
      star.lastBurst = 0;
      star.reveal = 0;
      star.enteredAt = performance.now();
    }
    state.viewMode = "body";
    state.activeGalaxy = star.galaxy;
    state.selected = star;
    state.hover = null;
    state.selectedCardBounds = null;
    document.body.classList.add("is-focused");
    document.body.classList.remove("is-hovering");
    cam.targetT = {
      x: star.galaxy.center.x,
      y: star.galaxy.center.y,
      z: star.galaxy.center.z,
    };
    const fit = fitDistance(star.photo);
    const bounds = zoomBounds(star);
    cam.distT = clamp(fit * 1.05, bounds.min, bounds.max);
    cam.velYaw = 0;
    cam.velPitch = 0;
    cam.autoHoldUntil = performance.now() + 3400;
    updateCaption();
    updateDataUI();
    updateIndexSelection();
  }

  function returnToGalaxy() {
    if (state.activeGalaxy) focusGalaxy(state.activeGalaxy);
  }

  function stepPlanet(delta) {
    const galaxy = state.activeGalaxy;
    if (!galaxy || !galaxy.planets.length) return;
    let index;
    if (state.selected?.type === "planet" && state.selected.galaxy === galaxy) {
      index = galaxy.planets.indexOf(state.selected);
    } else {
      index = delta > 0 ? -1 : 0;
    }
    const next = (index + delta + galaxy.planets.length) % galaxy.planets.length;
    selectPlanet(galaxy.planets[next], { close: false });
  }

  function zoomByFactor(factor) {
    const bounds = zoomBounds();
    state.userZoomed = true;
    state.zoomLockUntil = performance.now() + 700;
    const next = cam.distT * factor;
    cam.distT = clamp(next, bounds.min, bounds.max);
    if (factor > 1 && next >= bounds.max) {
      // Keep the target at the far edge, but let cam.dist damp into it.
      // Snapping cam.dist here causes a visible one-frame hitch.
      cam.distT = bounds.max;
    }
    cam.autoHoldUntil = performance.now() + 2200;
  }

  function zoomByDirection(direction) {
    zoomByFactor(direction > 0 ? 0.76 : 1.32);
  }

  function pickBody(screenX, screenY) {
    if (state.selected && state.selectedCardBounds) {
      const b = state.selectedCardBounds;
      if (
        screenX >= b.x &&
        screenX <= b.x + b.w &&
        screenY >= b.y &&
        screenY <= b.y + b.h
      ) {
        return state.selected;
      }
    }
    const basis = cameraBasis();
    let best = null;
    let bestZ = Infinity;
    if (state.centeredPlanet && state.viewMode !== "body") {
      const centeredP = projectPoint(state.centeredPlanet.pos, basis);
      if (centeredP) {
        const radius = Math.max(
          24,
          state.centeredPlanet.worldRadius * centeredP.scale * 1.55
        );
        const dx = screenX - centeredP.x;
        const dy = screenY - centeredP.y;
        if (dx * dx + dy * dy <= radius * radius) {
          return state.centeredPlanet;
        }
      }
    }
    for (const galaxy of state.galaxies) {
      const starP = projectPoint(galaxy.center, basis);
      if (starP) {
        const radius = Math.max(24, galaxy.star.worldRadius * starP.scale * 1.45);
        const dx = screenX - starP.x;
        const dy = screenY - starP.y;
        if (dx * dx + dy * dy <= radius * radius && starP.z < bestZ) {
          best = galaxy.star;
          bestZ = starP.z;
        }
      }
      const centeredGalaxy = state.centeredPlanet?.galaxy === galaxy;
      for (const planet of galaxy.planets) {
        if (!centeredGalaxy && planetVisibilityFor(planet) < 0.15) continue;
        const p = projectPoint(planet.pos, basis);
        if (!p) continue;
        const radius = Math.max(18, planet.worldRadius * p.scale * 1.55);
        const dx = screenX - p.x;
        const dy = screenY - p.y;
        if (dx * dx + dy * dy <= radius * radius && p.z < bestZ) {
          best = planet;
          bestZ = p.z;
        }
      }
    }
    return best;
  }

  function pickMoon(screenX, screenY) {
    if (state.viewMode === "body") return null;
    const basis = cameraBasis();
    let best = null;
    let bestDistance = 18 * 18;
    for (const galaxy of state.galaxies) {
      const centeredGalaxy = state.centeredPlanet?.galaxy === galaxy;
      for (const planet of galaxy.planets) {
        if (!centeredGalaxy && planetVisibilityFor(planet) < 0.15) continue;
        if (!planet.moon?.text) continue;
        const p = projectPoint(planet.pos, basis);
        if (!p) continue;
        const r = Math.max(0.4, planet.worldRadius * p.scale);
        if (r < 1.5) continue;
        const moon = moonPositionFor(planet, p, r, state.now);
        if (!moon) continue;
        const dx = screenX - moon.x;
        const dy = screenY - moon.y;
        const distance = dx * dx + dy * dy;
        if (distance <= bestDistance) {
          bestDistance = distance;
          best = { planet, moon };
        }
      }
    }
    return best;
  }

  function updateHover(screenX, screenY) {
    if (state.dragging) return;
    const moonHit = pickMoon(screenX, screenY);
    state.moonHoverPlanet = moonHit ? moonHit.planet : null;
    const body = moonHit ? null : pickBody(screenX, screenY);
    state.hover = body && body !== state.selected ? body : null;
    if (moonHit || state.hover) document.body.classList.add("is-hovering");
    else document.body.classList.remove("is-hovering");
    setCursorAura(
      Boolean(moonHit || state.hover),
      moonHit ? moonHit.planet : state.hover,
      screenX,
      screenY
    );
  }

  function handleTap(screenX, screenY) {
    const moonHit = pickMoon(screenX, screenY);
    if (moonHit) {
      if (state.moonNotePlanet === moonHit.planet) closeMoonNote();
      else openMoonNote(moonHit.planet);
      return;
    }
    if (state.moonNotePlanet) {
      closeMoonNote();
      return;
    }
    const body = pickBody(screenX, screenY);
    if (!body) {
      if (state.centeredPlanet) {
        if (state.centeredFromOverview) focusOverview();
        else if (state.activeGalaxy) focusGalaxy(state.activeGalaxy);
      } else if (state.selected) {
        returnToGalaxy();
      } else if (state.viewMode === "galaxy") {
        focusOverview();
      }
      return;
    }
    if (body.type === "planet") {
      if (state.viewMode === "body") {
        if (body === state.selected) {
          if ((body.reveal || 0) < 0.94) selectPlanet(body, { close: true });
        } else {
          selectPlanet(body, { close: false });
        }
        return;
      }
      if (body === state.centeredPlanet) {
        selectPlanet(body, { close: false });
      } else {
        centerPlanet(body);
      }
      return;
    }
    if (body.type === "star") {
      if (state.viewMode === "overview" || body.galaxy !== state.activeGalaxy) {
        focusGalaxy(body.galaxy);
        return;
      }
      if (!body.photo) {
        focusOverview();
        return;
      }
      if (body === state.selected) {
        if ((body.reveal || 0) < 0.94) selectStar(body, { close: true });
      } else {
        selectStar(body, { close: false });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Adding photos
  // ---------------------------------------------------------------------------

  function galaxyCapacity(galaxy) {
    if (!galaxy) return 0;
    const themeSlot = galaxy.star.photo ? 0 : 1;
    const planetRoom = Math.max(0, MAX_PLANETS - galaxy.planets.length);
    const totalRoom = Math.max(0, MAX_PHOTOS - totalPhotoCount());
    return Math.max(0, Math.min(themeSlot + planetRoom, totalRoom));
  }

  async function handleFiles(fileList) {
    if (state.remoteSession) {
      showToast("远程相册只读，不能添加照片");
      return;
    }
    if (state.loading) return;
    const files = Array.from(fileList || []).filter(fileLooksLikeImage);
    if (!files.length) {
      showToast("没有可读取的图片");
      return;
    }
    let galaxy = state.activeGalaxy;
    if (!galaxy) {
      galaxy = makeInitialGalaxy();
      focusGalaxy(galaxy);
    }
    const room = galaxyCapacity(galaxy);
    if (room === 0) {
      if (totalPhotoCount() >= MAX_PHOTOS) showToast("星图照片已达上限");
      else showToast("本星系已容纳不下更多行星");
      return;
    }
    const batch = files.slice(0, room);
    const skipped = files.length - batch.length;
    const keepOverview = state.viewMode === "overview";
    state.loading = true;
    showLoading("正在让照片入轨…", 0);
    const loaded = [];
    let failed = 0;
    for (let i = 0; i < batch.length; i += 1) {
      const file = batch[i];
      try {
        let asset;
        try {
          asset = await decodePhotoFile(file);
        } catch (error) {
          asset = await decodePhotoFileFallback(file);
        }
        loaded.push(asset);
      } catch (error) {
        failed += 1;
      }
      setLoadingProgress(
        (i + 1) / batch.length,
        `正在让照片入轨… ${i + 1} / ${batch.length}`
      );
      if (i % 3 === 0) await new Promise((resolve) => requestAnimationFrame(resolve));
    }

    let themeSet = false;
    let planetsAdded = 0;
    if (loaded.length) {
      if (!galaxy.star.photo) {
        setTheme(galaxy, loaded.shift());
        themeSet = true;
      }
      for (const asset of loaded) {
        if (galaxy.planets.length >= MAX_PLANETS) break;
        galaxy.planets.push(makePlanet(asset, galaxy));
        planetsAdded += 1;
      }
      layoutOrbits(galaxy);
      spreadGalaxiesApart();
      if (keepOverview) focusOverview();
      else focusGalaxy(galaxy);
      updateDataUI();
      buildIndex();
      scheduleLocalGallerySave();
      const pieces = [];
      if (themeSet) pieces.push("主题恒星已点亮");
      if (planetsAdded) pieces.push(`${planetsAdded} 颗行星入轨`);
      let message = pieces.join(" · ") || "拍摄对象已入轨";
      if (failed + skipped) message += ` · ${failed + skipped} 张未加入`;
      showToast(message);
    } else {
      showToast("这些照片暂时无法读取");
    }
    state.loading = false;
    hideLoading();
  }

  // ---------------------------------------------------------------------------
  // Galaxy creation
  // ---------------------------------------------------------------------------

  function finishNewGalaxy(center, burstX, burstY) {
    if (state.remoteSession) {
      showToast("远程相册只读");
      return;
    }
    if (state.galaxies.length >= MAX_GALAXIES) {
      showToast("星系数量已达上限");
      return;
    }
    const galaxy = makeGalaxy(center);
    state.galaxies.push(galaxy);
    state.activeGalaxy = galaxy;
    state.selected = null;
    spreadGalaxiesApart();
    focusOverview();
    updateDataUI();
    buildIndex();
    scheduleLocalGallerySave();
    spawnBurstAt(
      burstX ?? view.w / 2,
      burstY ?? view.h / 2,
      galaxy.hue,
      true
    );
    showToast(`新星系 ${galaxy.name} 已加入星图`);
  }

  function createGalaxyAtScreen(screenX, screenY) {
    const center = proposeGalaxyCenter(screenX, screenY);
    finishNewGalaxy(center, screenX, screenY);
  }

  function createGalaxyNearActive() {
    if (state.remoteSession) {
      showToast("远程相册只读");
      return;
    }
    if (state.galaxies.length >= MAX_GALAXIES) {
      showToast("星系数量已达上限");
      return;
    }
    const center = proposeGalaxyNearActive();
    finishNewGalaxy(center);
  }

  // ---------------------------------------------------------------------------
  // Orbits and camera update
  // ---------------------------------------------------------------------------

  function updateOrbits(dt) {
    for (const galaxy of state.galaxies) {
      for (const planet of galaxy.planets) {
        planet.angle = (planet.angle + (dt * TAU) / Math.max(8, planet.period)) % TAU;
        planet.pos = orbitPosition(planet);
      }
    }
  }

  function updateCamera(dt, now) {
    if (!cam.dragging) {
      if (Math.abs(cam.velYaw) > 0.0004 || Math.abs(cam.velPitch) > 0.0004) {
        cam.yawT += cam.velYaw * dt;
        cam.pitchT = clamp(cam.pitchT + cam.velPitch * dt, -1.18, 1.18);
        const decay = Math.exp(-3.1 * dt);
        cam.velYaw *= decay;
        cam.velPitch *= decay;
      }
      if (state.auto && !reduceMotion && now > cam.autoHoldUntil) {
        cam.yawT +=
          (state.selected || state.centeredPlanet ? 0.012 : 0.036) * dt;
      }
    }

    const yawLambda = cam.dragging ? 22 : 6.2;
    cam.yaw = damp(cam.yaw, cam.yawT, yawLambda, dt);
    cam.pitch = damp(cam.pitch, clamp(cam.pitchT, -1.18, 1.18), 7.2, dt);
    if (cam.entrance) {
      const t = clamp(
        (now - cam.entrance.start) / Math.max(1, cam.entrance.duration),
        0,
        1
      );
      const eased = cam.entrance.ease === "out"
        ? 1 - Math.pow(1 - t, 3)
        : smootherStep(t);
      cam.dist = lerp(cam.entrance.from, cam.entrance.to, eased);
      if (t >= 1) cam.entrance = null;
    } else {
      cam.dist = damp(cam.dist, cam.distT, 5.4, dt);
    }
    const followedPlanet =
      state.centeredPlanet ||
      (state.viewMode === "body" && state.selected?.type === "planet"
        ? state.selected
        : null);
    if (followedPlanet) {
      cam.targetT.x = followedPlanet.pos.x;
      cam.targetT.y = followedPlanet.pos.y;
      cam.targetT.z = followedPlanet.pos.z;
    }
    const targetLambda = followedPlanet ? 10.5 : 5.2;
    cam.target.x = damp(cam.target.x, cam.targetT.x, targetLambda, dt);
    cam.target.y = damp(cam.target.y, cam.targetT.y, targetLambda, dt);
    cam.target.z = damp(cam.target.z, cam.targetT.z, targetLambda, dt);

    const layout = focusLayout();
    const targetCx = state.selected ? layout.cx : view.w / 2;
    const targetCy = state.selected ? layout.cy : view.h / 2;
    frame.cx = damp(frame.cx, targetCx, 4.6, dt);
    frame.cy = damp(frame.cy, targetCy, 4.6, dt);

    const bounds = zoomBounds();
    cam.distT = clamp(cam.distT, bounds.min, bounds.max);
    cam.dist = Math.max(40, cam.dist);
  }

  function updateReveals(basis, now) {
    let selectedReveal = 0;
    for (const galaxy of state.galaxies) {
      const bodies = [galaxy.star, ...galaxy.planets];
      for (const body of bodies) {
        if (body !== state.selected) {
          body.reveal = 0;
          continue;
        }
        const photo = body.type === "planet" ? body : body.photo;
        if (!photo) continue;
        const center = body.type === "star" ? galaxy.center : body.pos;
        const entryElapsed = (now - (body.enteredAt || now)) / 900;
        const reveal = smoothstep(0, 1, entryElapsed);
        selectedReveal = reveal;
        const previous = body.lastReveal || 0;
        if (reveal > 0.37 && previous <= 0.37) {
          const p = projectPoint(center, basis);
          if (p) spawnBurstAt(p.x, p.y, body.photoHue ?? body.hue, false);
        }
        body.reveal = reveal;
        body.lastReveal = reveal;
        if (reveal > 0.955) markSeen(body);
      }
    }
    state.selectedReveal = selectedReveal;
  }

  // ---------------------------------------------------------------------------
  // Sparks
  // ---------------------------------------------------------------------------

  function spawnBurstAt(x, y, hue, big = false) {
    const rand = Math.random;
    const count = big ? 34 : 22;
    for (let i = 0; i < count; i += 1) {
      const angle = rand() * TAU;
      const speed = (big ? 35 : 22) + rand() * (big ? 160 : 105);
      state.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 0.8 + rand() * 1.2,
        size: 0.6 + rand() * 2.1,
        hue,
        ring: false,
      });
    }
    state.sparks.push({
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1.45,
      size: 1,
      hue,
      ring: true,
      big,
    });
  }

  function drawSparks(dt) {
    if (!state.sparks.length) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = state.sparks.length - 1; i >= 0; i -= 1) {
      const spark = state.sparks[i];
      spark.life += dt;
      if (spark.life >= spark.maxLife) {
        state.sparks.splice(i, 1);
        continue;
      }
      const t = spark.life / spark.maxLife;
      if (spark.ring) {
        const radius = 12 + easeOutCubic(t) * (spark.big ? 145 : 88);
        ctx.globalAlpha = (1 - t) * (spark.big ? 0.5 : 0.34);
        ctx.strokeStyle = `hsla(${spark.hue},92%,80%,1)`;
        ctx.lineWidth = spark.big ? 1.4 : 0.9;
        ctx.beginPath();
        ctx.arc(spark.x, spark.y, radius, 0, TAU);
        ctx.stroke();
        continue;
      }
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vx *= Math.exp(-1.4 * dt);
      spark.vy = spark.vy * Math.exp(-1.4 * dt) + 10 * dt;
      ctx.globalAlpha = (1 - t) * 0.76;
      ctx.fillStyle = `hsla(${spark.hue},92%,80%,1)`;
      const s = spark.size * (1 - t * 0.45);
      ctx.fillRect(spark.x - s / 2, spark.y - s / 2, s, s);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  function drawOrbits(basis) {
    if (state.selected) return;
    const galaxies =
      state.viewMode === "overview"
        ? state.galaxies
        : [state.activeGalaxy].filter(Boolean);
    if (!galaxies.some((galaxy) => galaxy.planets.length)) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    for (const galaxy of galaxies) {
      if (!galaxy || !galaxy.planets.length) continue;
      const active = galaxy === state.activeGalaxy;
      let sceneFade = 1;
      if (state.viewMode === "overview") {
        const z = cam.dist / Math.max(1, overviewDistance());
        sceneFade = clamp((3.6 - z) / 0.9, 0, 1);
      } else if (active) {
        const z = cam.dist / Math.max(1, systemViewDistance(galaxy));
        sceneFade =
          clamp((z - 0.2) / 0.16, 0, 1) * clamp((7.0 - z) / 1.5, 0, 1);
      }
      if (sceneFade <= 0.02) continue;
      for (const planet of galaxy.planets) {
        ctx.beginPath();
        let started = false;
        const steps = 48;
        for (let i = 0; i <= steps; i += 1) {
          const point = orbitPosition(planet, (i / steps) * TAU);
          const p = projectPoint(point, basis);
          if (p && p.z > 2) {
            if (!started) {
              ctx.moveTo(p.x, p.y);
              started = true;
            } else {
              ctx.lineTo(p.x, p.y);
            }
          } else {
            started = false;
          }
        }
        ctx.globalAlpha = (active ? 0.1 : 0.042) * sceneFade;
        ctx.strokeStyle = `hsla(${planet.hue},84%,76%,1)`;
        ctx.lineWidth = active ? 0.7 : 0.55;
        ctx.stroke();

        if (active) {
          const span = 0.24;
          let previous = null;
          for (let j = 0; j <= 9; j += 1) {
            const a = planet.angle - span * (j / 9);
            const p = projectPoint(orbitPosition(planet, a), basis);
            if (p && p.z > 2) {
              if (previous) {
                ctx.globalAlpha = 0.13 * (1 - j / 9) * sceneFade;
                ctx.strokeStyle = `hsla(${planet.hue},96%,82%,1)`;
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.moveTo(previous.x, previous.y);
                ctx.lineTo(p.x, p.y);
                ctx.stroke();
              }
              previous = p;
            } else {
              previous = null;
            }
          }
        }
      }
    }
    ctx.restore();
  }

  function drawPlanet(planet, basis, now) {
    const p = projectPoint(planet.pos, basis);
    if (!p) return;
    const active = planet.galaxy === state.activeGalaxy;
    const selected = planet === state.selected;
    const hovered = planet === state.hover;
    const r = Math.max(0.4, planet.worldRadius * p.scale);
    const twinkle = reduceMotion ? 0.92 : 0.86 + Math.sin(now * 0.0013 + planet.seed) * 0.14;
    const intro = smoothstep(0, 1, (now - planet.galaxy.birthAt) / 1400);
    const visibility = planetVisibilityFor(planet);
    if (visibility < 0.02) return;
    const dim = (active ? 1 : 0.55) * visibility;

    if (r < 1.5) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.3 * dim;
      const size = 5;
      ctx.drawImage(planet.glow, p.x - size, p.y - size, size * 2, size * 2);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const glowR = Math.max(r * 1.82, 7) * (hovered ? 1.12 : 1);
    ctx.globalAlpha = (selected ? 0.76 : 0.34) * dim * twinkle * intro;
    ctx.drawImage(planet.glow, p.x - glowR, p.y - glowR, glowR * 2, glowR * 2);
    ctx.restore();

    if (r > 2.3 && planet.planetTexture) {
      const diskR = r;
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, diskR, 0, TAU);
      ctx.clip();
      ctx.globalAlpha = 0.95 * dim;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(
        planet.planetTexture,
        p.x - diskR,
        p.y - diskR,
        diskR * 2,
        diskR * 2
      );
      // The planet texture is pre-lit on a sphere, so only the thin
      // atmosphere/grain overlays remain here.
      const atmosphere = ctx.createRadialGradient(
        p.x,
        p.y,
        diskR * 0.84,
        p.x,
        p.y,
        diskR
      );
      atmosphere.addColorStop(0, "rgba(255,255,255,0)");
      atmosphere.addColorStop(0.7, `hsla(${planet.hue},70%,82%,0.035)`);
      atmosphere.addColorStop(1, `hsla(${planet.hue},84%,84%,0.20)`);
      ctx.fillStyle = atmosphere;
      ctx.fillRect(p.x - diskR, p.y - diskR, diskR * 2, diskR * 2);

      // A restrained specular kiss on the illuminated shoulder keeps the
      // photographed sphere from reading as a flat pasted disk.
      if (diskR > 12) {
        const specular = ctx.createRadialGradient(
          p.x - diskR * 0.28,
          p.y - diskR * 0.32,
          0,
          p.x - diskR * 0.28,
          p.y - diskR * 0.32,
          diskR * 0.72
        );
        specular.addColorStop(0, "rgba(255,255,255,0.13)");
        specular.addColorStop(0.42, "rgba(255,255,255,0.035)");
        specular.addColorStop(1, "rgba(255,255,255,0)");
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.75 * dim;
        ctx.fillStyle = specular;
        ctx.fillRect(p.x - diskR, p.y - diskR, diskR * 2, diskR * 2);
        ctx.restore();
      }

      if (diskR > 42) {
        ctx.globalCompositeOperation = "overlay";
        ctx.globalAlpha = 0.04 * dim;
        ctx.fillStyle = getGrainPattern(ctx);
        ctx.fillRect(p.x - diskR, p.y - diskR, diskR * 2, diskR * 2);
      }
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.36 * dim;
      ctx.strokeStyle = `hsla(${planet.hue},90%,86%,0.78)`;
      ctx.lineWidth = Math.max(0.6, diskR * 0.009);
      ctx.beginPath();
      ctx.arc(p.x, p.y, diskR + 0.35, Math.PI * 0.98, Math.PI * 1.46);
      ctx.stroke();
      ctx.globalAlpha = 0.23 * dim;
      ctx.strokeStyle = `hsla(${planet.hue},88%,80%,0.55)`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, diskR + 0.35, Math.PI * 0.04, Math.PI * 0.58);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.62 * dim * twinkle;
      ctx.fillStyle = `hsla(${planet.hue},94%,78%,0.9)`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, r * 0.6), 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    if (hovered && !selected) {
      ctx.save();
      ctx.globalAlpha = 0.38;
      ctx.strokeStyle = `hsla(${planet.hue},94%,84%,0.9)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(8, r + 5), 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    if (
      planet.moon?.text &&
      !selected &&
      state.viewMode !== "body"
    ) {
      const moon = moonPositionFor(planet, p, r, now);
      if (moon) drawMoonPoint(planet, moon, dim, now);
    }

    if (selected) {
      ctx.save();
      ctx.globalAlpha = 0.26 * (1 - (planet.reveal || 0));
      ctx.strokeStyle = `hsla(${planet.hue},94%,84%,0.9)`;
      ctx.lineWidth = 0.9;
      const base = Math.max(20, r + 14);
      const rotation = now * 0.0002;
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, base + i * 6, rotation + i * 2.1, rotation + i * 2.1 + 0.66);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function moonPeriodFor(planet) {
    const seed = Number.isFinite(planet?.seed) ? planet.seed : 0;
    return 20 + Math.abs((seed * 7.13) % 44);
  }

  function moonPhaseFor(planet) {
    const seed = Number.isFinite(planet?.seed) ? planet.seed : 0;
    return (seed * 1.913) % TAU;
  }

  function moonPositionFor(planet, p, r, now) {
    const moon = planet.moon;
    if (!moon?.text) return null;
    if (!Number.isFinite(moon.period)) moon.period = moonPeriodFor(planet);
    if (!Number.isFinite(moon.phase)) moon.phase = moonPhaseFor(planet);
    const period = Math.max(12, moon.period);
    const angle =
      moon.phase + (now / 1000) * (TAU / period);
    const orbit = Math.max(11, r * 2.45);
    return {
      x: p.x + Math.cos(angle) * orbit,
      y: p.y + Math.sin(angle) * orbit * 0.52,
      centerX: p.x,
      centerY: p.y,
      orbit,
      r,
      angle,
    };
  }

  function drawMoonPoint(planet, moon, dim, now) {
    const hovered = state.moonHoverPlanet === planet;
    const twinkle = reduceMotion
      ? 0.96
      : 0.84 + Math.sin(now * 0.00175 + planet.seed * 1.4) * 0.16;
    const core = clamp(moon.r * 0.22, 2.0, 3.9);
    const glowR = Math.max(9, core * 5.4);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // A short orbit arc makes the tiny satellite readable without turning it
    // into another lit body.
    ctx.globalAlpha = (0.2 + (hovered ? 0.08 : 0)) * dim;
    ctx.strokeStyle = `hsla(${(planet.hue + 32) % 360},72%,84%,0.9)`;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(
      moon.centerX,
      moon.centerY,
      moon.orbit,
      moon.orbit * 0.52,
      0,
      moon.angle - 1.12,
      moon.angle + 0.12
    );
    ctx.stroke();

    ctx.globalAlpha =
      (0.38 + (hovered ? 0.1 : 0)) * dim * twinkle;
    const glow = ctx.createRadialGradient(
      moon.x,
      moon.y,
      0,
      moon.x,
      moon.y,
      glowR
    );
    glow.addColorStop(0, "rgba(244, 251, 255, 0.88)");
    glow.addColorStop(
      0.34,
      `hsla(${(planet.hue + 32) % 360},76%,88%,0.24)`
    );
    glow.addColorStop(1, "rgba(210, 236, 255, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(moon.x, moon.y, glowR, 0, TAU);
    ctx.fill();

    ctx.globalAlpha =
      (0.82 + (hovered ? 0.1 : 0)) * dim * twinkle;
    ctx.fillStyle = "rgba(246, 252, 255, 0.98)";
    ctx.beginPath();
    ctx.arc(
      moon.x,
      moon.y,
      core * (0.94 + (twinkle - 0.84) * 0.35),
      0,
      TAU
    );
    ctx.fill();

    if (hovered) {
      ctx.globalAlpha = 0.38 * dim;
      ctx.strokeStyle = `hsla(${(planet.hue + 32) % 360},78%,88%,0.9)`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(moon.x, moon.y, core + 5, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFarStarPoint(star, p, r, active, dim, now, amount = 1) {
    const hovered = star === state.hover;
    const twinkle = reduceMotion
      ? 0.94
      : 0.82 + 0.18 * Math.sin(now * 0.00135 + star.seed);
    const core = clamp(r * 0.3, 1.2, 3.0);
    const glowR = Math.max(5.5, core * 5.4);
    const outerR = glowR * 1.75;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha =
      (active ? 0.9 : 0.5) *
      dim *
      amount *
      twinkle *
      (hovered ? 1.18 : 1);
    const outer = ctx.createRadialGradient(
      p.x,
      p.y,
      glowR * 0.3,
      p.x,
      p.y,
      outerR
    );
    outer.addColorStop(0, `hsla(${star.galaxy.hue},90%,82%,0.26)`);
    outer.addColorStop(1, `hsla(${star.galaxy.hue},90%,70%,0)`);
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.arc(p.x, p.y, outerR, 0, TAU);
    ctx.fill();

    const glow = ctx.createRadialGradient(
      p.x,
      p.y,
      0,
      p.x,
      p.y,
      glowR
    );
    glow.addColorStop(0, "rgba(255,255,255,0.99)");
    glow.addColorStop(0.26, `hsla(${star.galaxy.hue},92%,88%,0.64)`);
    glow.addColorStop(1, `hsla(${star.galaxy.hue},90%,72%,0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, glowR, 0, TAU);
    ctx.fill();

    ctx.globalAlpha =
      (active ? 0.99 : 0.62) *
      dim *
      amount *
      twinkle;
    ctx.fillStyle = "rgba(255,255,255,1)";
    ctx.beginPath();
    ctx.arc(p.x, p.y, core, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawStar(star, basis, now) {
    const galaxy = star.galaxy;
    const p = projectPoint(galaxy.center, basis);
    if (!p) return;
    const active = galaxy === state.activeGalaxy;
    const selected = star === state.selected;
    const hovered = star === state.hover;
    const intro = smoothstep(0, 1, (now - galaxy.birthAt) / 1500);
    const r = Math.max(0.5, star.worldRadius * p.scale);
    const dim = (active ? 1 : 0.6) * intro;
    const twinkle = reduceMotion ? 0.94 : 0.86 + Math.sin(now * 0.0011 + star.seed) * 0.14;
    const minDim = Math.min(view.w, view.h);
    const overviewMode = state.viewMode === "overview";
    const focusRatio = overviewMode
      ? cam.dist / Math.max(1, overviewDistance())
      : cam.dist / Math.max(1, systemViewDistance(galaxy));
    const farAmount =
      state.viewMode === "body"
        ? 0
        : overviewMode
          ? smoothstep(3.6, 4.5, focusRatio)
          : smoothstep(8.0, 12.0, focusRatio);
    const solidFade = 1 - farAmount;
    if (solidFade <= 0.02) {
      drawFarStarPoint(star, p, r, active, dim, now, 1);
      return;
    }
    const motion = reduceMotion ? 0.18 : 1;
    const pulseA = 0.5 + 0.5 * Math.sin(now * 0.0012 + star.seed * 0.83);
    const pulseB = 0.5 + 0.5 * Math.sin(now * 0.00084 + star.seed * 1.37 + 1.4);
    const coverPresence = clamp(r / (minDim * 0.5), 0, 1);
    const haloFade =
      active && state.viewMode !== "body"
        ? overviewMode
          ? clamp((4.4 - focusRatio) / 1.0, 0, 1)
          : clamp((9.5 - focusRatio) / 2.5, 0, 1)
        : 1;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const glowR =
      Math.min(Math.max(r * 3.4, 9), minDim * 0.72) *
      (hovered ? 1.08 : 1);
    ctx.globalAlpha =
      (0.28 + 0.09 * pulseA) *
      dim *
      twinkle *
      (1 - coverPresence * 0.2) *
      solidFade;
    ctx.drawImage(star.glow, p.x - glowR, p.y - glowR, glowR * 2, glowR * 2);

    if (active) {
      const coronaR = r * (2.0 + 0.16 * pulseB);
      ctx.globalAlpha =
        (0.14 + 0.07 * pulseA) *
        dim *
        (1 - coverPresence * 0.24) *
        (0.5 + 0.5 * haloFade) *
        solidFade;
      const corona = ctx.createRadialGradient(
        p.x,
        p.y,
        r * 0.18,
        p.x,
        p.y,
        coronaR
      );
      corona.addColorStop(0, "rgba(255,255,255,0.16)");
      corona.addColorStop(0.4, `hsla(${galaxy.hue},92%,75%,0.13)`);
      corona.addColorStop(1, `hsla(${galaxy.hue},92%,65%,0)`);
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(p.x, p.y, coronaR, 0, TAU);
      ctx.fill();
    }

    const flareSize = Math.min(Math.max(r * 4.6, 12), minDim * 0.66);
    const flareRotation =
      now * (0.00004 + 0.00012 * motion) +
      star.seed * 0.02 +
      Math.sin(now * 0.00062 + star.seed) * 0.035 * motion;
    const flareAlpha =
      (active ? 0.26 : 0.11) *
      dim *
      (0.78 + 0.22 * pulseA) *
      (1 - coverPresence * 0.14) *
      solidFade;
    ctx.globalAlpha = flareAlpha;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(flareRotation);
    ctx.scale(
      1 + (pulseA - 0.5) * 0.22 * motion,
      1 + (pulseB - 0.5) * 0.22 * motion
    );
    ctx.drawImage(star.flare, -flareSize, -flareSize, flareSize * 2, flareSize * 2);
    ctx.restore();

    // Four travelling glints keep the cardinal rays alive without changing
    // their four-point silhouette.
    if (motion > 0.3 && flareSize > 20) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 4; i += 1) {
        const phase =
          (now * 0.00021 * motion + i * 0.24 + star.seed * 0.0013) % 1;
        const distance = flareSize * (0.3 + phase * 0.64);
        const angle = flareRotation + i * (Math.PI / 2);
        const tail = Math.max(3, flareSize * 0.018);
        const dirX = Math.cos(angle);
        const dirY = Math.sin(angle);
        ctx.globalAlpha =
          Math.sin(phase * Math.PI) *
          (active ? 0.16 : 0.06) *
          dim *
          (0.5 + 0.5 * pulseB) *
          solidFade;
        ctx.strokeStyle = "rgba(255,255,255,0.95)";
        ctx.lineWidth = Math.max(0.6, r * 0.01);
        ctx.beginPath();
        ctx.moveTo(
          p.x + dirX * (distance - tail),
          p.y + dirY * (distance - tail)
        );
        ctx.lineTo(p.x + dirX * distance, p.y + dirY * distance);
        ctx.stroke();
      }
      ctx.restore();
    }

    // The four cardinal rays are drawn procedurally as well as the soft
    // sprite, so their length and brightness can breathe independently.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const rayInner = Math.max(2, r * 0.5);
    for (let i = 0; i < 4; i += 1) {
      const rayPulse =
        0.5 + 0.5 * Math.sin(now * 0.00155 + i * 1.73 + star.seed * 0.91);
      const rayLength =
        flareSize * (0.32 + 0.22 * rayPulse) * (1 + (pulseA - 0.5) * 0.1);
      const angle =
        flareRotation +
        i * (Math.PI / 2) +
        Math.sin(now * 0.00072 + star.seed + i * 1.31) * 0.04 * motion;
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);
      const tipX = p.x + dirX * Math.max(rayLength, rayInner + 4);
      const tipY = p.y + dirY * Math.max(rayLength, rayInner + 4);
      const startX = p.x + dirX * rayInner;
      const startY = p.y + dirY * rayInner;
      const rayGradient = ctx.createLinearGradient(
        startX,
        startY,
        tipX,
        tipY
      );
      rayGradient.addColorStop(0, "rgba(255,255,255,0)");
      rayGradient.addColorStop(0.16, `hsla(${galaxy.hue},96%,86%,0.9)`);
      rayGradient.addColorStop(0.46, "rgba(255,255,255,0.96)");
      rayGradient.addColorStop(1, `hsla(${galaxy.hue},92%,82%,0)`);
      ctx.globalAlpha =
        (active ? 0.3 : 0.12) *
        dim *
        (0.55 + 0.45 * rayPulse) *
        (1 - coverPresence * 0.08) *
        solidFade;
      ctx.strokeStyle = rayGradient;
      ctx.lineWidth = Math.max(0.9, r * 0.012);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      ctx.globalAlpha *= 0.8;
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = Math.max(0.55, r * 0.0035);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(
        p.x + dirX * Math.max(rayLength * 0.82, rayInner + 2),
        p.y + dirY * Math.max(rayLength * 0.82, rayInner + 2)
      );
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();

    if (star.photo) {
      const diskR = Math.max(1, r * 0.84);
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, diskR, 0, TAU);
      ctx.clip();
      ctx.globalAlpha =
        (0.97 + coverPresence * 0.03) * dim * solidFade;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(
        star.photoTexture,
        p.x - diskR,
        p.y - diskR,
        diskR * 2,
        diskR * 2
      );

      // The cover is pre-rendered as a lit sphere (spherical texture mapping,
      // limb darkening and specular baked into the texture), so the large view
      // no longer reads as a flat circular sticker.
      const atmosphere = ctx.createRadialGradient(
        p.x,
        p.y,
        diskR * 0.84,
        p.x,
        p.y,
        diskR
      );
      atmosphere.addColorStop(0, "rgba(255,255,255,0)");
      atmosphere.addColorStop(0.7, `hsla(${star.photoHue},72%,82%,0.02)`);
      atmosphere.addColorStop(1, `hsla(${star.photoHue},88%,86%,0.14)`);
      ctx.fillStyle = atmosphere;
      ctx.fillRect(p.x - diskR, p.y - diskR, diskR * 2, diskR * 2);

      if (diskR > 18) {
        ctx.globalCompositeOperation = "overlay";
        ctx.globalAlpha = 0.05 * dim * solidFade;
        ctx.fillStyle = getGrainPattern(ctx);
        ctx.fillRect(p.x - diskR, p.y - diskR, diskR * 2, diskR * 2);
      }
      ctx.restore();

      const rimPulse = 0.5 + 0.5 * Math.sin(now * 0.0016 + star.seed * 0.6);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = (0.2 + 0.06 * rimPulse) * dim * solidFade;
      ctx.strokeStyle = `hsla(${star.photoHue},92%,86%,0.82)`;
      ctx.lineWidth = Math.max(0.7, diskR * 0.0045);
      ctx.shadowColor = `hsla(${star.photoHue},92%,82%,0.42)`;
      ctx.shadowBlur = Math.max(2, diskR * 0.022);
      ctx.beginPath();
      ctx.arc(p.x, p.y, diskR + 0.35, 0, TAU);
      ctx.stroke();
      const rimArc = now * (0.00035 + 0.00012 * motion) + star.seed;
      ctx.globalAlpha = (0.24 + 0.08 * rimPulse) * dim * solidFade;
      ctx.lineWidth = Math.max(0.8, diskR * 0.0035);
      ctx.beginPath();
      ctx.arc(p.x, p.y, diskR + 1.2, rimArc, rimArc + 0.85);
      ctx.stroke();
      ctx.globalAlpha = (0.1 + 0.03 * rimPulse) * dim * solidFade;
      ctx.strokeStyle = `hsla(${star.photoHue + 18},62%,88%,0.6)`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, diskR + 0.2, Math.PI * 0.18, Math.PI * 0.55);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = dim * twinkle * solidFade;
      const core = Math.max(2, r * 0.36);
      const cg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, core);
      cg.addColorStop(0, "rgba(255,255,255,1)");
      cg.addColorStop(0.35, `hsla(${galaxy.hue},95%,90%,0.95)`);
      cg.addColorStop(0.72, `hsla(${galaxy.hue},94%,76%,0.36)`);
      cg.addColorStop(1, `hsla(${galaxy.hue},94%,70%,0)`);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(p.x, p.y, core, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    if (active && haloFade > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      if (star.photo) {
        const coverR = Math.max(1, r * 0.84) + 2;
        ctx.beginPath();
        ctx.rect(0, 0, view.w, view.h);
        ctx.arc(p.x, p.y, coverR, 0, TAU, true);
        ctx.clip();
      }
      for (let k = 0; k < 2; k += 1) {
        const factor = k === 0 ? 1.62 : 2.16;
        const baseR = Math.max(r * factor, 12);
        const breathe =
          1 +
          Math.sin(now * (k === 0 ? 0.0012 : 0.00085) + star.seed + k * 2.1) *
            0.055 *
            motion;
        const tilt =
          (k === 0 ? -0.42 : 0.34) +
          Math.sin(now * 0.00046 + star.seed * 0.7 + k * 2.4) *
            0.17 *
            motion;
        const ringAlpha =
          (k === 0 ? 0.14 : 0.065) *
          dim *
          (0.62 + 0.38 * Math.sin(now * 0.0011 + star.seed + k * 1.9)) *
          (1 - coverPresence * 0.12) *
          haloFade *
          solidFade;
        ctx.globalAlpha = ringAlpha;
        ctx.strokeStyle = `hsla(${galaxy.hue},90%,82%,0.9)`;
        ctx.lineWidth = k === 0 ? Math.max(0.7, r * 0.004) : Math.max(0.5, r * 0.0028);
        ctx.beginPath();
        ctx.ellipse(
          p.x,
          p.y,
          baseR * breathe,
          baseR * 0.4 * breathe,
          tilt,
          0,
          TAU
        );
        ctx.stroke();

        const sweep =
          now * (k === 0 ? 0.00027 : -0.00018) + star.seed + k * 2.2;
        ctx.globalAlpha = ringAlpha * 1.7;
        ctx.lineWidth = k === 0 ? Math.max(0.9, r * 0.006) : Math.max(0.6, r * 0.004);
        ctx.beginPath();
        ctx.ellipse(
          p.x,
          p.y,
          baseR * breathe,
          baseR * 0.4 * breathe,
          tilt,
          sweep,
          sweep + 0.95
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    if (farAmount > 0.02) {
      drawFarStarPoint(star, p, r, active, dim, now, farAmount);
    }

    if (selected) {
      ctx.save();
      ctx.globalAlpha = 0.32 * (1 - (star.reveal || 0));
      ctx.strokeStyle = `hsla(${galaxy.hue},94%,86%,0.9)`;
      ctx.lineWidth = 0.9;
      const base = Math.max(22, r + 18);
      const rotation = now * 0.00016;
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, base + i * 7, rotation + i * 2.1, rotation + i * 2.1 + 0.7);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  const labelLayer = document.getElementById("labelLayer");

  function ensureGalaxyLabel(id) {
    let entry = state.galaxyLabelEls.get(id);
    if (!entry) {
      const root = document.createElement("div");
      root.className = "galaxy-label";
      const name = document.createElement("span");
      name.className = "galaxy-name";
      const count = document.createElement("span");
      count.className = "galaxy-count";
      root.append(name, count);
      labelLayer?.appendChild(root);
      entry = { root, name, count };
      state.galaxyLabelEls.set(id, entry);
    }
    return entry;
  }

  function ensurePlanetLabel(id) {
    let entry = state.planetLabelEls.get(id);
    if (!entry) {
      const root = document.createElement("div");
      root.className = "planet-label";
      const name = document.createElement("span");
      name.className = "planet-name";
      const time = document.createElement("span");
      time.className = "planet-time";
      root.append(name, time);
      labelLayer?.appendChild(root);
      entry = { root, name, time };
      state.planetLabelEls.set(id, entry);
    }
    return entry;
  }

  function hideUnusedLabels(map, drawn) {
    for (const [id, entry] of map) {
      if (!drawn.has(id)) entry.root.style.display = "none";
    }
  }

  function hideAllLabels() {
    for (const entry of state.galaxyLabelEls.values()) entry.root.style.display = "none";
    for (const entry of state.planetLabelEls.values()) entry.root.style.display = "none";
  }

  function snapCanvasPixel(value) {
    const dpr = view.dpr || 1;
    return Math.round(value * dpr) / dpr;
  }

  function drawLabels(basis, now) {
    let labelFade = 1;
    if (state.viewMode === "galaxy" && state.activeGalaxy) {
      const z = cam.dist / Math.max(1, systemViewDistance(state.activeGalaxy));
      labelFade =
        clamp((z - 0.18) / 0.18, 0, 1) * clamp((7.0 - z) / 1.5, 0, 1);
    } else if (state.viewMode === "overview") {
      const z = cam.dist / Math.max(1, overviewDistance());
      labelFade = clamp((3.6 - z) / 0.9, 0, 1);
    }
    if (labelFade <= 0.02) {
      hideAllLabels();
      return;
    }

    const placed = [];
    const drawn = new Set();
    for (const galaxy of state.galaxies) {
      if (
        state.selected &&
        state.selected.galaxy === galaxy &&
        state.selectedReveal > 0.08
      ) {
        continue;
      }
      const p = projectPoint(galaxy.center, basis);
      if (!p) continue;
      const r = Math.max(2, galaxy.star.worldRadius * p.scale);
      const active = galaxy === state.activeGalaxy;
      const intro = smoothstep(0, 1, (now - galaxy.birthAt) / 1500);
      if (intro < 0.02) continue;
      const x = p.x;
      const belowY = p.y + r + (active ? 42 : 32);
      const aboveY = p.y - r - (active ? 34 : 26);
      let side = state.galaxyLabelSides.get(galaxy.id);
      if (side !== "above" && side !== "below") {
        side = belowY <= view.h - 24 ? "below" : "above";
      }
      if (side === "below" && belowY > view.h - 24) side = "above";
      else if (side === "above" && aboveY < 20) side = "below";
      const y = side === "below" ? belowY : aboveY;
      if (
        x < -120 ||
        x > view.w + 120 ||
        y < 20 ||
        y > view.h - 10
      ) {
        continue;
      }
      state.galaxyLabelSides.set(galaxy.id, side);
      const fontSize = active ? 24 : 16;
      const width = galaxy.name.length * fontSize * 0.78 + 30;
      const rect = { x: x - width / 2, y: y - fontSize, w: width, h: fontSize + 24 };
      const overlap = placed.some(
        (other) =>
          rect.x < other.x + other.w &&
          rect.x + rect.w > other.x &&
          rect.y < other.y + other.h &&
          rect.y + rect.h > other.y
      );
      if (overlap && !active) continue;
      placed.push(rect);

      const alpha = (active ? 0.97 : 0.4) * intro * labelFade;
      const labelEntry = ensureGalaxyLabel(galaxy.id);
      drawn.add(galaxy.id);
      labelEntry.root.style.display = "block";
      labelEntry.root.style.opacity = String(alpha);
      labelEntry.root.style.left = "0";
      labelEntry.root.style.top = "0";
      labelEntry.root.style.transform = `translate3d(${x}px, ${y - fontSize}px, 0) translateX(-50%)`;
      labelEntry.root.style.transformOrigin = "50% 100%";
      labelEntry.name.textContent = galaxy.name;
      labelEntry.name.style.fontSize = `${fontSize}px`;
      const count = galaxy.planets.length;
      labelEntry.count.textContent = count > 0 ? `${count} 颗行星` : "";
      labelEntry.count.style.display = count > 0 ? "block" : "none";
      labelEntry.count.style.fontSize = "9px";
      labelEntry.count.style.color = `hsla(${galaxy.hue},70%,88%,0.7)`;

      ctx.save();
      ctx.textRendering = "geometricPrecision";

      if (active) {
        ctx.globalAlpha = alpha * 0.35;
        ctx.strokeStyle = `hsla(${galaxy.hue},90%,82%,0.8)`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(x - 12, y - fontSize - 9);
        ctx.lineTo(x + 12, y - fontSize - 9);
        ctx.stroke();
      }
      ctx.restore();
    }
    hideUnusedLabels(state.galaxyLabelEls, drawn);
  }

  function drawPlanetInfoLabels(basis) {
    if (!state.showInfo || state.viewMode !== "galaxy") {
      hideUnusedLabels(state.planetLabelEls, new Set());
      return;
    }
    const galaxy = state.activeGalaxy;
    if (!galaxy || !galaxy.planets.length) {
      hideUnusedLabels(state.planetLabelEls, new Set());
      return;
    }
    const zoomRatio = cam.dist / Math.max(1, systemViewDistance(galaxy));
    if (zoomRatio < 0.24 || zoomRatio > 2.5) {
      hideUnusedLabels(state.planetLabelEls, new Set());
      return;
    }
    const compact = view.w < 620;
    const nameFont = compact ? 11 : 12;
    const timeFont = 9;
    const padX = compact ? 8 : 11;
    const maxNameWidth = compact ? 116 : 148;
    const placed = [];
    const reserved = [];
    const drawn = new Set();

    const galaxyP = projectPoint(galaxy.center, basis);
    if (galaxyP) {
      const galaxyR = Math.max(
        2,
        galaxy.star.worldRadius * galaxyP.scale
      );
      let titleY = galaxyP.y + galaxyR + 42;
      if (titleY > view.h - 24) titleY = galaxyP.y - galaxyR - 34;
      const titleWidth = galaxy.name.length * 23 * 0.78 + 30;
      reserved.push({
        x: galaxyP.x - titleWidth / 2 - 8,
        y: titleY - 31,
        w: titleWidth + 16,
        h: 66,
      });
      reserved.push({
        x: galaxyP.x - galaxyR - 8,
        y: galaxyP.y - galaxyR - 8,
        w: galaxyR * 2 + 16,
        h: galaxyR * 2 + 16,
      });
    }

    const overlapArea = (a, b) =>
      Math.max(
        0,
        Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
      ) *
      Math.max(
        0,
        Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
      );

    const entries = [];
    galaxy.planets.forEach((planet, index) => {
      const p = projectPoint(planet.pos, basis);
      if (!p) return;
      const r = Math.max(1, planet.worldRadius * p.scale);
      if (
        p.x < -180 ||
        p.x > view.w + 180 ||
        p.y < -120 ||
        p.y > view.h + 120
      ) {
        return;
      }
      entries.push({ planet, index, p, r });
      reserved.push({
        x: p.x - r - 7,
        y: p.y - r - 7,
        w: r * 2 + 14,
        h: r * 2 + 14,
      });
    });

    entries.forEach(({ planet, index, p, r }) => {
      const time = formatTimestamp(planet.timestamp);
      ctx.save();
      ctx.textRendering = "geometricPrecision";
      ctx.font = `500 ${nameFont}px ${CANVAS_UI}`;
      let name = planet.title || `行星 ${pad2(index + 1)}`;
      if (ctx.measureText(name).width > maxNameWidth) {
        while (
          name.length > 1 &&
          ctx.measureText(`${name}…`).width > maxNameWidth
        ) {
          name = name.slice(0, -1);
        }
        name = `${name}…`;
      }
      const nameW = ctx.measureText(name).width;
      ctx.font = `500 ${timeFont}px ${CANVAS_UI}`;
      const timeW = time ? ctx.measureText(time).width : 0;
      const w = Math.max(nameW, timeW) + padX * 2;
      const h = time ? (compact ? 28 : 31) : compact ? 19 : 21;
      const below = p.y + r + (compact ? 12 : 15);
      const above = p.y - r - h - (compact ? 12 : 15);
      const titleRect = reserved[0];
      const previousSide = state.planetLabelSides.get(planet.id);

      const candidates = [
        { x: p.x - w / 2, y: below, kind: "below" },
        { x: p.x - w / 2, y: above, kind: "above" },
        { x: p.x + r + 12, y: p.y - h / 2, kind: "right" },
        { x: p.x - r - w - 12, y: p.y - h / 2, kind: "left" },
        { x: p.x + r * 0.55 + 7, y: p.y + r * 0.55 + 9, kind: "below" },
        { x: p.x - r * 0.55 - w - 7, y: p.y + r * 0.55 + 9, kind: "below" },
        { x: p.x + r * 0.55 + 7, y: p.y - r * 0.55 - h - 9, kind: "above" },
        { x: p.x - r * 0.55 - w - 7, y: p.y - r * 0.55 - h - 9, kind: "above" },
        { x: p.x - w / 2, y: p.y + r + h + 32, kind: "below" },
        { x: p.x - w / 2, y: p.y - r - h * 2 - 32, kind: "above" },
      ];
      if (titleRect) {
        candidates.push(
          { x: p.x - w / 2, y: titleRect.y + titleRect.h + 8, kind: "below" },
          { x: p.x - w / 2, y: titleRect.y - h - 8, kind: "above" },
          { x: titleRect.x + titleRect.w + 8, y: p.y - h / 2, kind: "right" },
          { x: titleRect.x - w - 8, y: p.y - h / 2, kind: "left" }
        );
      }

      let best = null;
      for (const candidate of candidates) {
        const test = {
          x: clamp(candidate.x, 8, view.w - w - 8),
          y: clamp(candidate.y, 8, view.h - h - 8),
          w,
          h,
        };
        let overlap = 0;
        for (const other of placed) overlap += overlapArea(test, other);
        for (const other of reserved) overlap += overlapArea(test, other);
        const centerDistance = Math.hypot(
          test.x + w / 2 - p.x,
          test.y + h / 2 - p.y
        );
        // Once a planet label has chosen a side, stay there unless the other
        // side is clearly better. This kills the above/below flicker caused by
        // tiny overlap/score changes while the planet is moving.
        const sidePenalty =
          previousSide && candidate.kind !== previousSide ? 900 : 0;
        const score = overlap * 80 + centerDistance + sidePenalty;
        if (!best || score < best.score) {
          best = { rect: test, score, overlap, kind: candidate.kind };
        }
      }
      if (!best) return;
      state.planetLabelSides.set(planet.id, best.kind);
      const rawRect = best.rect;
      const rect = {
        x: rawRect.x,
        y: rawRect.y,
        w: rawRect.w,
        h: rawRect.h,
      };
      const hue = planet.hue ?? galaxy.hue;
      placed.push(rect);
      const labelEntry = ensurePlanetLabel(planet.id);
      drawn.add(planet.id);
      labelEntry.root.style.display = "block";
      labelEntry.root.style.width = `${rawRect.w}px`;
      labelEntry.root.style.height = `${rawRect.h}px`;
      labelEntry.root.style.transform = `translate3d(${rawRect.x}px, ${rawRect.y}px, 0)`;
      labelEntry.root.style.opacity = "0.94";
      labelEntry.name.textContent = name;
      labelEntry.name.style.left = `${padX}px`;
      labelEntry.name.style.fontSize = `${nameFont}px`;
      labelEntry.name.style.top = time ? (compact ? "3px" : "4px") : "50%";
      labelEntry.name.style.transform = time ? "none" : "translateY(-50%)";
      labelEntry.time.textContent = time || "";
      labelEntry.time.style.display = time ? "block" : "none";
      labelEntry.time.style.left = `${padX}px`;
      labelEntry.time.style.top = compact ? "16px" : "19px";
      labelEntry.time.style.fontSize = `${timeFont}px`;
      labelEntry.time.style.color = `hsla(${hue},70%,88%,0.65)`;

      const targetX = clamp(p.x, rect.x, rect.x + rect.w);
      const targetY = clamp(p.y, rect.y, rect.y + rect.h);
      const lineX = targetX - p.x;
      const lineY = targetY - p.y;
      const lineLength = Math.hypot(lineX, lineY) || 1;
      ctx.globalAlpha = 0.2;
      ctx.strokeStyle = `hsla(${hue},86%,82%,1)`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(
        p.x + (lineX / lineLength) * (r + 2),
        p.y + (lineY / lineLength) * (r + 2)
      );
      ctx.lineTo(targetX, targetY);
      ctx.stroke();

      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, compact ? 5.5 : 6.5);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = "rgba(4, 7, 16, 0.56)";
      ctx.fill();
      ctx.strokeStyle = `hsla(${hue},74%,80%,0.14)`;
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.globalAlpha = 0.78;
      ctx.fillStyle = `hsla(${hue},86%,82%,0.9)`;
      ctx.fillRect(
        rect.x + (compact ? 4 : 5),
        rect.y + (time ? (compact ? 6 : 7) : compact ? 5 : 6),
        1.4,
        time ? (compact ? 15 : 17) : compact ? 8 : 9
      );

      ctx.restore();
    });
    hideUnusedLabels(state.planetLabelEls, drawn);
  }

  function drawSelectedCard(basis, now) {
    const body = state.selected;
    if (!body) return;
    const photo = body.type === "planet" ? body : body.photo;
    if (!photo) return;
    const center = body.type === "planet" ? body.pos : body.galaxy.center;
    const p = projectPoint(center, basis);
    if (!p) return;
    const reveal = body.reveal || 0;
    if (reveal <= 0.002) return;

    const sw = photo.worldW * p.scale;
    const sh = photo.worldH * p.scale;
    const maxDim = Math.max(sw, sh);
    const imageScale = 0.72 + easeOutCubic(reveal) * 0.28;
    const drawW = sw * imageScale;
    const drawH = sh * imageScale;
    const alpha = smoothstep(0.035, 0.56, reveal);
    const clipR = Math.max(
      8,
      maxDim * (0.08 + Math.pow(clamp(reveal, 0, 1), 0.82) * 0.72)
    );
    const corner = Math.max(7, Math.min(18, maxDim * 0.014));
    const halfDiag = Math.hypot(drawW, drawH) / 2;
    const useRoundedClip = reveal > 0.84 || clipR >= halfDiag * 0.985;
    const hue = photo.hue ?? body.hue;

    state.selectedCardBounds =
      reveal > 0.35
        ? {
            x: p.x - drawW / 2,
            y: p.y - drawH / 2,
            w: drawW,
            h: drawH,
          }
        : null;

    ctx.save();
    ctx.globalAlpha = alpha;
    if (useRoundedClip) {
      roundRectPath(ctx, p.x - drawW / 2, p.y - drawH / 2, drawW, drawH, corner);
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(2, clipR), 0, TAU);
    }
    ctx.clip();
    const backing = ctx.createLinearGradient(p.x, p.y - drawH / 2, p.x, p.y + drawH / 2);
    backing.addColorStop(0, "rgba(9,12,24,0.88)");
    backing.addColorStop(1, "rgba(3,5,12,0.94)");
    ctx.fillStyle = backing;
    ctx.fillRect(p.x - drawW / 2 - 2, p.y - drawH / 2 - 2, drawW + 4, drawH + 4);
    ctx.globalAlpha = alpha * 0.99;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(photo.image, p.x - drawW / 2, p.y - drawH / 2, drawW, drawH);
    const sheen = ctx.createLinearGradient(0, p.y - drawH / 2, 0, p.y + drawH * 0.3);
    sheen.addColorStop(0, `rgba(255,255,255,${0.07 * reveal})`);
    sheen.addColorStop(0.55, "rgba(255,255,255,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(p.x - drawW / 2, p.y - drawH / 2, drawW, drawH * 0.62);
    ctx.restore();

    if (!useRoundedClip && reveal < 0.9) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const rimAlpha = (1 - reveal) * 0.42;
      const rim = ctx.createRadialGradient(
        p.x,
        p.y,
        Math.max(1, clipR * 0.78),
        p.x,
        p.y,
        Math.max(2, clipR * 1.16)
      );
      rim.addColorStop(0, `hsla(${hue},94%,80%,0)`);
      rim.addColorStop(0.52, `hsla(${hue},94%,80%,${rimAlpha})`);
      rim.addColorStop(1, `hsla(${hue},94%,80%,0)`);
      ctx.fillStyle = rim;
      ctx.fillRect(
        p.x - clipR * 1.2,
        p.y - clipR * 1.2,
        clipR * 2.4,
        clipR * 2.4
      );
      ctx.restore();
    }

    if (reveal > 0.36) {
      const frameAlpha = smoothstep(0.36, 0.86, reveal);
      const x0 = p.x - drawW / 2;
      const y0 = p.y - drawH / 2;
      ctx.save();
      ctx.globalAlpha = frameAlpha;
      ctx.strokeStyle = `hsla(${hue},70%,88%,0.24)`;
      ctx.lineWidth = 1;
      roundRectPath(ctx, x0, y0, drawW, drawH, corner);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      roundRectPath(ctx, x0 - 1.5, y0 - 1.5, drawW + 3, drawH + 3, corner + 1.5);
      ctx.stroke();

      if (reveal > 0.85) {
        ctx.globalAlpha = smoothstep(0.85, 1, reveal) * 0.9;
        ctx.strokeStyle = "rgba(230,247,255,0.62)";
        ctx.lineWidth = 1.2;
        const tick = Math.min(20, maxDim * 0.04);
        const inset = 9;
        const corners = [
          [x0, y0, 1, 1],
          [x0 + drawW, y0, -1, 1],
          [x0, y0 + drawH, 1, -1],
          [x0 + drawW, y0 + drawH, -1, -1],
        ];
        for (const [cx, cy, sx, sy] of corners) {
          ctx.beginPath();
          ctx.moveTo(cx + sx * inset, cy + sy * inset + sy * tick);
          ctx.lineTo(cx + sx * inset, cy + sy * inset);
          ctx.lineTo(cx + sx * inset + sx * tick, cy + sy * inset);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (reveal < 0.58 && body === state.selected) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = (1 - reveal) * 0.32;
      const pulse = 1 + Math.sin(now * 0.0018) * 0.05;
      ctx.drawImage(
        body.glow,
        p.x - maxDim * 0.48 * pulse,
        p.y - maxDim * 0.48 * pulse,
        maxDim * 0.96 * pulse,
        maxDim * 0.96 * pulse
      );
      ctx.restore();
    }
  }

  function zoomNorm(bounds) {
    const min = Math.max(1, bounds.min);
    const max = Math.max(min + 1, bounds.max);
    return clamp(
      Math.log(Math.max(min, cam.dist) / min) / Math.log(max / min),
      0,
      1
    );
  }

  function updateUiPerFrame(now) {
    if (!state.selected) {
      const bounds = zoomBounds();
      const norm = zoomNorm(bounds);
      dom.zoomLevel.style.top = `${4 + norm * 88}%`;
      return;
    }
    const pct = Math.round((state.selected.reveal || 0) * 100);
    if (pct !== state.lastUiPct) {
      state.lastUiPct = pct;
      dom.capBar.style.width = `${pct}%`;
      let status = "正在靠近";
      if ((state.selected.reveal || 0) > 0.96) status = "已显影";
      else if ((state.selected.reveal || 0) > 0.025) status = `正在显影 ${pct}%`;
      dom.capStatus.textContent = status;
      dom.capStatus.classList.toggle("is-arrived", (state.selected.reveal || 0) > 0.96);
    }
    const bounds = zoomBounds();
    const norm = zoomNorm(bounds);
    dom.zoomLevel.style.top = `${4 + norm * 88}%`;
  }

  function render(now) {
    if (online.open) {
      state.last = now;
      requestAnimationFrame(render);
      return;
    }
    syncViewportSize();
    const dt = Math.min(0.05, Math.max(0.001, (now - state.last) / 1000));
    state.last = now;
    state.now = now;
    perf.frames += 1;
    perf.elapsed += dt;
    if (perf.frames >= 45) {
      const average = perf.elapsed / perf.frames;
      if (!document.hidden && now - perf.lastChange > 1400) {
        if (average > 0.021 && view.qualityScale > 0.7) {
          view.qualityScale = Math.max(0.7, view.qualityScale - 0.1);
          resize();
          perf.lastChange = now;
        } else if (average < 0.0135 && view.qualityScale < 1) {
          view.qualityScale = Math.min(1, view.qualityScale + 0.05);
          resize();
          perf.lastChange = now;
        }
      }
      perf.frames = 0;
      perf.elapsed = 0;
    }
    updateOrbits(dt);
    updateCamera(dt, now);
    const basis = cameraBasis();
    updateReveals(basis, now);

    if (gpuStars.active) {
      if (bctx) {
        bctx.clearRect(0, 0, view.w, view.h);
        drawBackdropSky(bctx, basis, now);
      }
      drawGpuStars(basis, now);
      ctx.clearRect(0, 0, view.w, view.h);
      drawVolumetricStars(basis, now);
      drawBrightStars(basis, now);
      drawSkyDecorStars(basis, now);
    } else {
      if (bctx) bctx.clearRect(0, 0, view.w, view.h);
      ctx.clearRect(0, 0, view.w, view.h);
      drawBackdrop(basis, now);
      drawVolumetricStars(basis, now);
      drawSkyDecorStars(basis, now);
    }
    drawOrbits(basis, now);

    const bodies = [];
    for (const galaxy of state.galaxies) {
      const starP = projectPoint(galaxy.center, basis);
      if (starP) {
        bodies.push({ body: galaxy.star, p: starP, z: starP.z });
      }
      for (const planet of galaxy.planets) {
        const p = projectPoint(planet.pos, basis);
        if (p) bodies.push({ body: planet, p, z: p.z });
      }
    }
    bodies.sort((a, b) => b.z - a.z);
    for (const item of bodies) {
      if (
        item.body === state.centeredPlanet &&
        state.viewMode !== "body"
      ) {
        continue;
      }
      if (item.body.type === "star") drawStar(item.body, basis, now);
      else drawPlanet(item.body, basis, now);
    }
    if (state.centeredPlanet && state.viewMode !== "body") {
      drawPlanet(state.centeredPlanet, basis, now);
    }

    drawPlanetInfoLabels(basis);
    drawLabels(basis, now);
    drawSelectedCard(basis, now);
    drawSparks(dt);
    updateUiPerFrame(now);
    requestAnimationFrame(render);
  }

  // ---------------------------------------------------------------------------
  // Pointer interaction
  // ---------------------------------------------------------------------------

  const pointers = new Map();
  let dragState = null;
  let pinchState = null;

  function pointerDistance() {
    const pts = Array.from(pointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  function stopDraggingVisual() {
    state.dragging = false;
    cam.dragging = false;
    document.body.classList.remove("is-dragging");
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    state.pointer.inside = true;
    document.body.classList.remove("is-hovering");
    hideCursorAura();
    if (pointers.size === 1) {
      dragState = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        moved: false,
      };
      pinchState = null;
      state.dragging = true;
      cam.dragging = true;
      cam.velYaw = 0;
      cam.velPitch = 0;
      document.body.classList.add("is-dragging");
    } else if (pointers.size === 2) {
      dragState = null;
      state.dragging = true;
      cam.dragging = true;
      const d = pointerDistance();
      const bounds = zoomBounds();
      pinchState = {
        startDist: d,
        cameraDist: clamp(cam.dist, bounds.min, bounds.max),
      };
    }
  });

  canvas.addEventListener("pointermove", (event) => {
    state.pointer.x = event.clientX;
    state.pointer.y = event.clientY;
    if (pointers.has(event.pointerId)) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    if (pointers.size >= 2 && pinchState) {
      const d = pointerDistance();
      if (d > 0 && pinchState.startDist > 0) {
        const bounds = zoomBounds();
        state.userZoomed = true;
        state.zoomLockUntil = performance.now() + 700;
        const pinchRatio = pinchState.startDist / d;
        cam.distT = clamp(
          pinchState.cameraDist * Math.pow(pinchRatio, 1.2),
          bounds.min,
          bounds.max
        );
        cam.autoHoldUntil = performance.now() + 3400;
      }
      state.dragging = true;
      return;
    }
    if (!dragState) {
      updateHover(event.clientX, event.clientY);
      return;
    }
    const now = performance.now();
    const dt = Math.max(0.008, (now - (state.lastMoveAt || now - 16)) / 1000);
    state.lastMoveAt = now;
    const dx = event.clientX - dragState.lastX;
    const dy = event.clientY - dragState.lastY;
    dragState.lastX = event.clientX;
    dragState.lastY = event.clientY;
    if (!dragState.moved) {
      const total = Math.hypot(
        event.clientX - dragState.startX,
        event.clientY - dragState.startY
      );
      if (total > 4) dragState.moved = true;
    }
    if (dragState.moved) {
      const yawDelta = -dx * 0.0035;
      const pitchDelta = dy * 0.003;
      cam.yawT += yawDelta;
      cam.pitchT = clamp(cam.pitchT + pitchDelta, -1.18, 1.18);
      cam.velYaw = clamp(lerp(cam.velYaw, yawDelta / dt, 0.35), -3.4, 3.4);
      cam.velPitch = clamp(lerp(cam.velPitch, pitchDelta / dt, 0.35), -2.2, 2.2);
      cam.autoHoldUntil = performance.now() + 2800;
    }
  });

  function endPointer(event) {
    const wasTracked = pointers.has(event.pointerId);
    pointers.delete(event.pointerId);
    if (event.pointerType !== "mouse") state.pointer.inside = false;
    if (pointers.size === 1) {
      const remaining = Array.from(pointers.entries())[0];
      dragState = {
        id: remaining[0],
        startX: remaining[1].x,
        startY: remaining[1].y,
        lastX: remaining[1].x,
        lastY: remaining[1].y,
        moved: true,
      };
      pinchState = null;
      cam.velYaw = 0;
      cam.velPitch = 0;
      return;
    }
    if (pointers.size === 0) {
      const wasDrag = Boolean(dragState && dragState.moved);
      const wasTap = Boolean(dragState && !dragState.moved && wasTracked);
      const tapX = event.clientX;
      const tapY = event.clientY;
      dragState = null;
      pinchState = null;
      stopDraggingVisual();
      cam.autoHoldUntil = performance.now() + 2200;
      if (wasTap) {
        handleTap(tapX, tapY);
      } else if (wasDrag) {
        updateHover(event.clientX, event.clientY);
      }
    }
  }

  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", (event) => {
    pointers.delete(event.pointerId);
    if (pointers.size === 0) {
      dragState = null;
      pinchState = null;
      stopDraggingVisual();
    }
  });

  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      event.stopPropagation();
      const raw = clamp(event.deltaY, -260, 260);
      const factor = Math.exp(raw * (event.deltaMode === 1 ? 0.024 : 0.00225));
      zoomByFactor(factor);
    },
    { passive: false }
  );

  canvas.addEventListener("pointerleave", () => {
    state.pointer.inside = false;
    if (!state.dragging) {
      state.hover = null;
      state.moonHoverPlanet = null;
      document.body.classList.remove("is-hovering");
    }
    hideCursorAura();
  });

  canvas.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    if (state.remoteSession) return;
    const body = pickBody(event.clientX, event.clientY);
    if (body) {
      if (body.type === "star") focusGalaxy(body.galaxy);
      else selectPlanet(body, { close: false });
      return;
    }
    if (state.selectedCardBounds) {
      const b = state.selectedCardBounds;
      if (
        event.clientX >= b.x &&
        event.clientX <= b.x + b.w &&
        event.clientY >= b.y &&
        event.clientY <= b.y + b.h
      ) {
        return;
      }
    }
    createGalaxyAtScreen(event.clientX, event.clientY);
  });

  // ---------------------------------------------------------------------------
  // UI events
  // ---------------------------------------------------------------------------

  function setAuto(enabled) {
    state.auto = enabled;
    cam.autoHoldUntil = performance.now() + 400;
    updateDataUI();
  }

  function armClear() {
    if (state.remoteSession) return;
    const hasContent =
      state.galaxies.length > 1 ||
      (state.activeGalaxy &&
        (state.activeGalaxy.star.photo || state.activeGalaxy.planets.length > 0));
    if (!hasContent) return;
    if (!clearArmed) {
      clearArmed = true;
      syncClearButton();
      window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        clearArmed = false;
        syncClearButton();
      }, 2800);
      return;
    }
    window.clearTimeout(clearTimer);
    clearArmed = false;
    syncClearButton();
    state.galaxies = [];
    state.selected = null;
    state.activeGalaxy = null;
    state.sparks = [];
    state.hover = null;
    state.selectedCardBounds = null;
    state.galaxySerial = 0;
    state.viewMode = "overview";
    document.body.classList.remove("is-focused");
    document.body.classList.remove("is-hovering");
    dom.caption.classList.remove("is-visible");
    stopDraggingVisual();
    makeInitialGalaxy();
    focusOverview({ instant: true });
    updateDataUI();
    buildIndex();
    scheduleLocalGallerySave();
    closeIndex();
    showToast("星图已重置");
  }

  // ---------------------------------------------------------------------------
  // Nebula Link: online albums, keys and remote viewing
  // ---------------------------------------------------------------------------

  function onlineOwnerToken() {
    if (online.owner) return online.owner;
    const storageKey = "stellarAtlas.onlineOwner";
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved && /^[a-f0-9]{48,96}$/i.test(saved)) {
        online.owner = saved;
        return saved;
      }
    } catch {
      // Storage can be unavailable; keep an in-memory identity.
    }
    const bytes = new Uint8Array(32);
    if (window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    const token = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
    online.owner = token;
    try {
      window.localStorage.setItem(storageKey, token);
    } catch {
      // Ignore storage restrictions.
    }
    return token;
  }

  function onlineResolveUrl(url) {
    if (!url) return "";
    if (/^(https?:)?\/\//i.test(url) || url.startsWith("data:")) return url;
    if (online.apiBase) return `${online.apiBase}${url}`;
    return url;
  }

  async function onlineApi(path, options = {}, withOwner = false, timeoutMs = 30000) {
    const headers = { Accept: "application/json", ...(options.headers || {}) };
    if (options.body !== undefined && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    if (withOwner) headers["X-Atlas-Owner"] = onlineOwnerToken();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetch(`${online.apiBase}${path}`, {
        ...options,
        headers,
        signal: controller.signal,
      });
    } catch (error) {
      const wrapped = new Error(
        error?.name === "AbortError"
          ? "联网请求超时"
          : "无法连接星云服务，请先启动联网版"
      );
      wrapped.cause = error;
      throw wrapped;
    } finally {
      window.clearTimeout(timer);
    }
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      const error = new Error(payload?.error || `星云服务返回 ${response.status}`);
      error.status = response.status;
      throw error;
    }
    online.reachable = true;
    dom.onlineDot.hidden = false;
    return payload;
  }

  function setOnlineStatus(text, kind = "") {
    dom.onlineStatus.textContent = text;
    dom.onlineStatus.classList.toggle("is-online", kind === "online");
    dom.onlineStatus.classList.toggle("is-error", kind === "error");
  }

  function setOnlineNote(element, text, kind = "") {
    if (!element) return;
    element.textContent = text || "";
    element.classList.toggle("is-error", kind === "error");
    element.classList.toggle("is-ok", kind === "ok");
  }

  function syncServerUrlField() {
    if (!dom.serverUrlInput) return;
    let override = "";
    try {
      override = window.localStorage.getItem("stellarAtlas.onlineApiBase") || "";
    } catch {
      override = "";
    }
    dom.serverUrlInput.value = override;
    const effective = online.apiBase || "当前页面同源";
    setOnlineNote(
      dom.serverUrlNote,
      override
        ? `已保存：${online.apiBase}`
        : `留空则使用${effective}`
    );
  }

  function saveServerUrl() {
    const raw = dom.serverUrlInput.value.trim();
    if (raw && !normalizeOnlineApiBase(raw)) {
      setOnlineNote(dom.serverUrlNote, "请输入以 http:// 或 https:// 开头的完整地址", "error");
      return;
    }
    const normalized = normalizeOnlineApiBase(raw);
    try {
      if (normalized) {
        window.localStorage.setItem("stellarAtlas.onlineApiBase", normalized);
      } else {
        window.localStorage.removeItem("stellarAtlas.onlineApiBase");
      }
    } catch {
      setOnlineNote(dom.serverUrlNote, "浏览器没有允许保存地址", "error");
      return;
    }
    online.apiBase = resolveOnlineApiBase();
    online.reachable = false;
    online.owner = null;
    dom.onlineDot.hidden = true;
    syncServerUrlField();
    setOnlineNote(dom.serverUrlNote, "地址已保存，正在重新连接…", "ok");
    refreshOnlineStats();
    if (online.tab === "mine") loadMine();
  }

  async function refreshOnlineStats() {
    try {
      const stats = await onlineApi("/api/stats");
      setOnlineStatus("已连接", "online");
      dom.onlineStats.textContent = `${stats.publicAlbums} 个公开相册 · ${stats.totalAlbums} 个星屿在线`;
      dom.randomAlbumBtn.disabled = stats.publicAlbums === 0;
      dom.randomAlbumBtn.title =
        stats.publicAlbums === 0 ? "目前没有公开相册" : "随机进入公开相册";
    } catch {
      online.reachable = false;
      dom.onlineDot.hidden = true;
      setOnlineStatus("未连接", "error");
      dom.onlineStats.textContent = "联网服务未连接 · 请用联网版启动";
      dom.randomAlbumBtn.disabled = true;
    }
  }

  function onlineNormalizeDir(dir) {
    const length = Math.hypot(dir.x, dir.y, dir.z) || 1;
    return { x: dir.x / length, y: dir.y / length, z: dir.z / length };
  }

  function onlineSkyDir(rand) {
    const y = rand() * 2 - 1;
    const angle = rand() * TAU;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    return { x: radius * Math.cos(angle), y, z: radius * Math.sin(angle) };
  }

  function onlineDirAround(base, rand, angle) {
    const reference =
      Math.abs(base.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    let t1 = onlineNormalizeDir({
      x: base.y * reference.z - base.z * reference.y,
      y: base.z * reference.x - base.x * reference.z,
      z: base.x * reference.y - base.y * reference.x,
    });
    const t2 = {
      x: base.y * t1.z - base.z * t1.y,
      y: base.z * t1.x - base.x * t1.z,
      z: base.x * t1.y - base.y * t1.x,
    };
    const radius = Math.sqrt(rand()) * angle;
    const around = rand() * TAU;
    return onlineNormalizeDir({
      x:
        base.x * Math.cos(radius) +
        t1.x * Math.sin(radius) * Math.cos(around) +
        t2.x * Math.sin(radius) * Math.sin(around),
      y:
        base.y * Math.cos(radius) +
        t1.y * Math.sin(radius) * Math.cos(around) +
        t2.y * Math.sin(radius) * Math.sin(around),
      z:
        base.z * Math.cos(radius) +
        t1.z * Math.sin(radius) * Math.cos(around) +
        t2.z * Math.sin(radius) * Math.sin(around),
    });
  }

  function seedOnlineSky() {
    if (online.stars && online.backgroundStars) return;
    const rand = mulberry32(0x51e11a7b);
    const clusterBases = [
      onlineNormalizeDir({ x: -0.22, y: 0.34, z: 0.92 }),
      onlineNormalizeDir({ x: -0.62, y: -0.1, z: 0.78 }),
      onlineNormalizeDir({ x: 0.58, y: -0.25, z: 0.8 }),
      onlineNormalizeDir({ x: 0.1, y: 0.68, z: 0.73 }),
      onlineNormalizeDir({ x: -0.18, y: -0.52, z: 0.84 }),
    ];
    const backgroundCount = window.innerWidth < 720 ? 1000 : 2600;
    online.backgroundStars = Array.from({ length: backgroundCount }, () => ({
      dir: onlineSkyDir(rand),
      size: 0.26 + rand() * 1.02,
      alpha: 0.18 + rand() * 0.66,
      phase: rand() * TAU,
      colorIndex: Math.floor(rand() * STAR_PALETTE.length),
      drift: 0.003 + rand() * 0.008,
    }));
    for (const base of clusterBases) {
      const clusterMembers = window.innerWidth < 720 ? 36 : 54;
      for (let i = 0; i < clusterMembers; i += 1) {
        online.backgroundStars.push({
          dir: onlineDirAround(base, rand, 0.08),
          size: 0.18 + rand() * 0.8,
          alpha: 0.14 + rand() * 0.5,
          phase: rand() * TAU,
          colorIndex: Math.floor(rand() * STAR_PALETTE.length),
          drift: 0.002 + rand() * 0.006,
        });
      }
    }

    // A small set of navigable stars. They share the same palette/sprites as
    // the atlas background; no bokeh discs or permanent rings.
    online.stars = Array.from({ length: 18 }, (_, index) => ({
      dir: onlineSkyDir(rand),
      size: 0.85 + rand() * 0.9,
      phase: rand() * TAU,
      colorIndex: Math.floor(rand() * STAR_PALETTE.length),
      flare: index < 5 || rand() < 0.12,
    }));

    online.brightFieldStars = Array.from({ length: 10 }, () => ({
      dir: onlineSkyDir(rand),
      size: 0.65 + rand() * 0.8,
      alpha: 0.22 + rand() * 0.35,
      phase: rand() * TAU,
      colorIndex: Math.floor(rand() * STAR_PALETTE.length),
      flare: rand() < 0.25,
    }));

    online.nebulae = [
      {
        dir: onlineNormalizeDir({ x: 0.58, y: 0.2, z: 0.82 }),
        angular: 0.36,
        hue: 272,
        alpha: 0.14,
        phase: 0.4,
      },
      {
        dir: onlineNormalizeDir({ x: -0.52, y: -0.18, z: 0.82 }),
        angular: 0.29,
        hue: 192,
        alpha: 0.1,
        phase: 2.1,
      },
      {
        dir: onlineNormalizeDir({ x: 0.12, y: -0.5, z: 0.85 }),
        angular: 0.24,
        hue: 320,
        alpha: 0.075,
        phase: 4.2,
      },
      {
        dir: onlineNormalizeDir({ x: -0.28, y: 0.4, z: 0.88 }),
        angular: 0.2,
        hue: 44,
        alpha: 0.032,
        phase: 5.1,
      },
    ];

    online.distantGalaxies = Array.from({ length: 5 }, () => ({
      dir: onlineSkyDir(rand),
      angular: 0.009 + rand() * 0.017,
      angle: rand() * TAU,
      alpha: 0.1 + rand() * 0.14,
      hue: [204, 272, 322, 188][Math.floor(rand() * 4)],
    }));

    online.camera.focal = Math.max(380, Math.min(online.canvasW || window.innerWidth, online.canvasH || window.innerHeight) * 1.02);
    online.camera.prevYaw = online.camera.yaw;
    online.camera.prevPitch = online.camera.pitch;
  }

  function resizeOnlineCanvas() {
    const rect = dom.onlineCanvas.getBoundingClientRect();
    const rawDpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const pixelBudgetDpr = Math.sqrt(2200000 / Math.max(1, width * height));
    const dpr = clamp(Math.min(rawDpr, 2, pixelBudgetDpr), 1, 2);
    online.dpr = dpr;
    if (
      dom.onlineCanvas.width !== Math.round(width * dpr) ||
      dom.onlineCanvas.height !== Math.round(height * dpr)
    ) {
      dom.onlineCanvas.width = Math.round(width * dpr);
      dom.onlineCanvas.height = Math.round(height * dpr);
    }
    online.canvasW = width;
    online.canvasH = height;
    online.camera.focal = Math.max(380, Math.min(width, height) * 1.02);
  }

  function projectOnlineSky(dir, yaw = online.camera.yaw, pitch = online.camera.pitch) {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    let x = dir.x * cy + dir.z * sy;
    let z = -dir.x * sy + dir.z * cy;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    let y = dir.y * cp - z * sp;
    z = dir.y * sp + z * cp;
    if (z <= 0.06) return null;
    const scale = online.camera.focal / z;
    return {
      x: online.canvasW / 2 + x * scale,
      y: online.canvasH / 2 - y * scale,
      z,
      scale,
    };
  }

  function drawOnlineSky(now) {
    if (!online.open) return;
    resizeOnlineCanvas();
    const ctx2 = dom.onlineCanvas.getContext("2d");
    if (!ctx2) return;
    const dpr = online.dpr || Math.min(window.devicePixelRatio || 1, 2);
    ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2.clearRect(0, 0, online.canvasW, online.canvasH);
    const w = online.canvasW;
    const h = online.canvasH;
    const t = now / 1000;
    const maxSide = Math.max(w, h);
    const cam = online.camera;
    const dt = Math.min(0.05, Math.max(0.001, (now - (online.lastFrame || now)) / 1000));
    online.lastFrame = now;

    if (!online.dragging) {
      cam.yaw += cam.velYaw * dt;
      cam.pitch += cam.velPitch * dt;
      cam.yaw += 0.00012 * dt;
      const decay = Math.exp(-2.8 * dt);
      cam.velYaw *= decay;
      cam.velPitch *= decay;
      if (Math.abs(cam.velYaw) < 0.00002) cam.velYaw = 0;
      if (Math.abs(cam.velPitch) < 0.00002) cam.velPitch = 0;
    }
    cam.pitch = clamp(cam.pitch, -1.18, 1.18);
    cam.yaw = ((cam.yaw % TAU) + TAU) % TAU;

    const previousYaw = cam.prevYaw;
    const previousPitch = cam.prevPitch;
    let yawDelta = cam.yaw - previousYaw;
    // The online sky wraps yaw at 2π. Compare across the seam so a full turn
    // does not register as a huge one-frame movement (which caused a trail
    // flash and a visible jolt at that exact angle).
    if (yawDelta > Math.PI) yawDelta -= TAU;
    else if (yawDelta < -Math.PI) yawDelta += TAU;
    const movement = Math.abs(yawDelta) + Math.abs(cam.pitch - previousPitch);
    const trailAlpha = clamp(movement * 26, 0, 0.36);
    const pointerX = online.pointer.x - 0.5;
    const pointerY = online.pointer.y - 0.5;

    // Same visual language as the atlas backdrop: soft nebula fields first,
    // then a dense field of tiny stars, then a few brighter stars with subtle
    // flares. The whole sky rotates with the camera.
    for (const nebula of online.nebulae) {
      const projected = projectOnlineSky(nebula.dir);
      if (!projected) continue;
      const size = Math.min(nebula.angular * cam.focal, maxSide * 1.5);
      ctx2.save();
      ctx2.translate(projected.x + pointerX * 4, projected.y + pointerY * 4);
      ctx2.rotate(nebula.phase * 0.18 + t * 0.00035);
      ctx2.scale(1, 0.7);
      const haze = ctx2.createRadialGradient(0, 0, 0, 0, 0, size);
      haze.addColorStop(0, `hsla(${nebula.hue},58%,58%,${nebula.alpha * clamp(projected.z * 3, 0, 1)})`);
      haze.addColorStop(0.42, `hsla(${nebula.hue},58%,50%,${nebula.alpha * 0.34 * clamp(projected.z * 3, 0, 1)})`);
      haze.addColorStop(1, `hsla(${nebula.hue},58%,44%,0)`);
      ctx2.fillStyle = haze;
      ctx2.fillRect(-size, -size, size * 2, size * 2);
      ctx2.restore();
    }

    for (const galaxy of online.distantGalaxies) {
      const projected = projectOnlineSky(galaxy.dir);
      if (!projected) continue;
      const size = Math.min(galaxy.angular * cam.focal, 42);
      ctx2.save();
      ctx2.translate(projected.x, projected.y);
      ctx2.rotate(galaxy.angle);
      ctx2.scale(1, 0.42);
      const glow = ctx2.createRadialGradient(0, 0, 0, 0, 0, size);
      glow.addColorStop(0, `hsla(${galaxy.hue},54%,78%,${galaxy.alpha * clamp(projected.z * 3, 0, 1)})`);
      glow.addColorStop(0.35, `hsla(${galaxy.hue},54%,66%,${galaxy.alpha * 0.55 * clamp(projected.z * 3, 0, 1)})`);
      glow.addColorStop(1, `hsla(${galaxy.hue},54%,54%,0)`);
      ctx2.fillStyle = glow;
      ctx2.beginPath();
      ctx2.arc(0, 0, size, 0, TAU);
      ctx2.fill();
      ctx2.restore();
    }

    ctx2.globalCompositeOperation = "lighter";
    for (const star of online.backgroundStars) {
      const projected = projectOnlineSky(star.dir);
      if (!projected) continue;
      const twinkle = 0.58 + 0.42 * Math.sin(t * 0.7 + star.phase);
      const [r, g, b] = STAR_PALETTE[star.colorIndex];
      if (trailAlpha > 0.006) {
        const previous = projectOnlineSky(star.dir, previousYaw, previousPitch);
        if (previous) {
          const dx = projected.x - previous.x;
          const dy = projected.y - previous.y;
          if (dx * dx + dy * dy > 1.2) {
            ctx2.globalAlpha = trailAlpha * clamp(projected.z * 2.4, 0.15, 1);
            ctx2.strokeStyle = `rgb(${r},${g},${b})`;
            ctx2.lineWidth = 0.8;
            ctx2.beginPath();
            ctx2.moveTo(previous.x, previous.y);
            ctx2.lineTo(projected.x, projected.y);
            ctx2.stroke();
          }
        }
      }
      ctx2.globalAlpha = star.alpha * (0.34 + twinkle * 0.66) * clamp(projected.z * 2.2, 0.3, 1);
      ctx2.fillStyle = `rgb(${r},${g},${b})`;
      ctx2.beginPath();
      ctx2.arc(projected.x, projected.y, star.size, 0, TAU);
      ctx2.fill();
    }

    for (const star of online.brightFieldStars) {
      const projected = projectOnlineSky(star.dir);
      if (!projected) continue;
      const twinkle = 0.75 + 0.25 * Math.sin(t * 0.5 + star.phase);
      const sprite = starField?.sprites?.[star.colorIndex];
      const glowSize = 5.5 + star.size * 4.5;
      ctx2.globalAlpha = star.alpha * twinkle * 0.8 * clamp(projected.z * 2.2, 0.3, 1);
      if (sprite) {
        ctx2.drawImage(sprite, projected.x - glowSize, projected.y - glowSize, glowSize * 2, glowSize * 2);
      } else {
        const [r, g, b] = STAR_PALETTE[star.colorIndex];
        ctx2.fillStyle = `rgb(${r},${g},${b})`;
        ctx2.beginPath();
        ctx2.arc(projected.x, projected.y, glowSize * 0.3, 0, TAU);
        ctx2.fill();
      }
      if (starField?.flareSprite) {
        const flareSize = glowSize * 1.9;
        ctx2.globalAlpha = star.alpha * twinkle * (star.flare ? 0.18 : 0.08) * clamp(projected.z * 2, 0.3, 1);
        ctx2.drawImage(
          starField.flareSprite,
          projected.x - flareSize,
          projected.y - flareSize,
          flareSize * 2,
          flareSize * 2
        );
      }
    }

    online.starHits = [];
    const hoverX = online.pointer.x * w;
    const hoverY = online.pointer.y * h;
    for (const star of online.stars) {
      const projected = projectOnlineSky(star.dir);
      if (!projected) continue;
      const pulse = 0.76 + 0.24 * Math.sin(t * 0.6 + star.phase);
      const hovered = Math.hypot(projected.x - hoverX, projected.y - hoverY) < 42;
      const sprite = starField?.sprites?.[star.colorIndex];
      const haloSize = (6 + star.size * 4) * (hovered ? 1.2 : 1);
      if (trailAlpha > 0.006) {
        const previous = projectOnlineSky(star.dir, previousYaw, previousPitch);
        if (previous) {
          const dx = projected.x - previous.x;
          const dy = projected.y - previous.y;
          if (dx * dx + dy * dy > 1.4) {
            const [r, g, b] = STAR_PALETTE[star.colorIndex];
            ctx2.globalAlpha = trailAlpha * 1.4;
            ctx2.strokeStyle = `rgb(${r},${g},${b})`;
            ctx2.lineWidth = 0.7;
            ctx2.beginPath();
            ctx2.moveTo(previous.x, previous.y);
            ctx2.lineTo(projected.x, projected.y);
            ctx2.stroke();
          }
        }
      }
      ctx2.globalAlpha = (0.24 + pulse * 0.12) * (hovered ? 1.3 : 1) * clamp(projected.z * 2, 0.35, 1);
      if (sprite) {
        ctx2.drawImage(
          sprite,
          projected.x - haloSize,
          projected.y - haloSize,
          haloSize * 2,
          haloSize * 2
        );
      } else {
        const [r, g, b] = STAR_PALETTE[star.colorIndex];
        const glow = ctx2.createRadialGradient(
          projected.x,
          projected.y,
          0,
          projected.x,
          projected.y,
          haloSize
        );
        glow.addColorStop(0, `rgba(${r},${g},${b},0.5)`);
        glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx2.fillStyle = glow;
        ctx2.beginPath();
        ctx2.arc(projected.x, projected.y, haloSize, 0, TAU);
        ctx2.fill();
      }
      if (starField?.flareSprite) {
        const flareSize = (hovered ? 18 : 10) + star.size * 4;
        ctx2.globalAlpha =
          (hovered ? 0.3 : 0.13 + (star.flare ? 0.09 : 0)) *
          pulse *
          clamp(projected.z * 2, 0.35, 1);
        ctx2.drawImage(
          starField.flareSprite,
          projected.x - flareSize,
          projected.y - flareSize,
          flareSize * 2,
          flareSize * 2
        );
      }
      const [r, g, b] = STAR_PALETTE[star.colorIndex];
      ctx2.globalAlpha = (0.9 + pulse * 0.1) * clamp(projected.z * 2, 0.35, 1);
      ctx2.fillStyle = `rgb(${r},${g},${b})`;
      ctx2.beginPath();
      ctx2.arc(projected.x, projected.y, Math.max(0.65, star.size * 0.72), 0, TAU);
      ctx2.fill();
      online.starHits.push({
        star,
        x: projected.x,
        y: projected.y,
        radius: Math.max(24, haloSize + 8),
      });
    }
    ctx2.globalCompositeOperation = "source-over";
    ctx2.globalAlpha = 1;
    cam.prevYaw = cam.yaw;
    cam.prevPitch = cam.pitch;
    online.raf = window.requestAnimationFrame(drawOnlineSky);
  }

  function startOnlineSky() {
    if (!online.open) return;
    seedOnlineSky();
    window.cancelAnimationFrame(online.raf);
    online.raf = window.requestAnimationFrame(drawOnlineSky);
  }

  function stopOnlineSky() {
    window.cancelAnimationFrame(online.raf);
    online.raf = 0;
  }

  function onlineStarAt(clientX, clientY) {
    const rect = dom.onlineCanvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    let nearest = null;
    let distance = Infinity;
    for (const hit of online.starHits) {
      const d = Math.hypot(x - hit.x, y - hit.y);
      if (d <= hit.radius && d < distance) {
        nearest = hit;
        distance = d;
      }
    }
    return nearest;
  }

  function openOnline(tab = "explore") {
    if (!dom.onlinePanel) return;
    if (state.editOpen) closePhotoEditor({ restoreFocus: false });
    if (state.indexOpen) closeIndex();
    if (state.moonNotePlanet) closeMoonNote();
    online.hint = tab === "explore";
    online.immersive = false;
    online.hud = false;
    online.dragging = false;
    online.drag = null;
    dom.onlinePanel.classList.remove(
      "is-immersive",
      "is-hud",
      "is-key-open",
      "is-dragging"
    );
    dom.onlineHud.setAttribute("aria-hidden", "true");
    online.camera.yaw = 0;
    online.camera.pitch = 0.03;
    online.camera.velYaw = 0;
    online.camera.velPitch = 0;
    online.camera.prevYaw = 0;
    online.camera.prevPitch = 0.03;
    online.lastFrame = 0;
    dom.onlinePanel.classList.add("is-open");
    dom.onlinePanel.setAttribute("aria-hidden", "false");
    hideCursorAura();
    document.body.classList.add("is-online-open");
    online.open = true;
    dom.onlineBtn.setAttribute("aria-expanded", "true");
    setOnlineNote(dom.keyNote, "");
    syncServerUrlField();
    showOnlineTab(tab);
    startOnlineSky();
    refreshOnlineStats();
    window.setTimeout(() => dom.closeOnline.focus({ preventScroll: true }), 80);
  }

  function closeOnline() {
    if (!online.open) return;
    online.open = false;
    online.hint = true;
    online.immersive = false;
    online.hud = false;
    online.dragging = false;
    online.drag = null;
    dom.onlinePanel.classList.remove(
      "is-open",
      "is-immersive",
      "is-hud",
      "is-key-open",
      "is-dragging"
    );
    dom.onlineHud.setAttribute("aria-hidden", "true");
    dom.onlinePanel.setAttribute("aria-hidden", "true");
    document.body.classList.remove("is-online-open");
    hideCursorAura();
    dom.onlineBtn.setAttribute("aria-expanded", "false");
    stopOnlineSky();
    closeQuickKey(false);
    if (!dom.keyResult.hidden) closeKeyResult();
    if (state.remoteSession) dom.leaveRemote.focus({ preventScroll: true });
    else dom.onlineBtn.focus({ preventScroll: true });
  }

  function showOnlineTab(tab) {
    const next = ["explore", "publish", "mine"].includes(tab) ? tab : "explore";
    online.tab = next;
    for (const button of dom.onlineTabs) {
      const active = button.dataset.onlineTab === next;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
    }
    for (const view of dom.onlineViews) {
      view.classList.toggle("is-active", view.dataset.view === next);
    }
    if (next !== "explore") {
      online.immersive = false;
      online.hud = false;
      dom.onlinePanel.classList.remove("is-immersive", "is-hud", "is-key-open", "is-dragging");
      dom.onlineHud.setAttribute("aria-hidden", "true");
      closeQuickKey(false);
    }
    if (next === "publish") preparePublishPanel();
    if (next === "mine") loadMine();
    if (next === "explore") startOnlineSky();
  }

  async function randomPublicAlbum() {
    if (online.busy) return;
    online.busy = true;
    dom.randomAlbumBtn.disabled = true;
    setOnlineStatus("正在寻找一颗星…", "online");
    try {
      const data = await onlineApi("/api/public/random");
      online.busy = false;
      await warpToAlbum(data.album, "公开星海");
    } catch (error) {
      online.busy = false;
      dom.randomAlbumBtn.disabled = false;
      setOnlineStatus("未连接", "error");
      setOnlineNote(dom.keyNote, error.message, "error");
      showToast(error.message);
    } finally {
      dom.randomAlbumBtn.disabled = false;
    }
  }

  async function unlockWithKey(event) {
    event.preventDefault();
    if (online.busy) return;
    const key = dom.keyInput.value.trim();
    if (!key) {
      setOnlineNote(dom.keyNote, "先输入一个密钥", "error");
      return;
    }
    online.busy = true;
    dom.unlockKeyBtn.disabled = true;
    setOnlineNote(dom.keyNote, "正在校验密钥…");
    try {
      const data = await onlineApi("/api/unlock", {
        method: "POST",
        body: JSON.stringify({ key }),
      });
      online.busy = false;
      setOnlineNote(dom.keyNote, "密钥有效 · 准备跃迁", "ok");
      dom.keyInput.value = "";
      await warpToAlbum(data.album, "密钥相册");
    } catch (error) {
      online.busy = false;
      setOnlineNote(dom.keyNote, error.message, "error");
    } finally {
      dom.unlockKeyBtn.disabled = false;
    }
  }

  function albumPhotoCount(galaxy) {
    return (galaxy.star.photo ? 1 : 0) + galaxy.planets.length;
  }

  function currentPublishGalaxy() {
    if (state.remoteSession) return null;
    return state.activeGalaxy || state.galaxies[0] || null;
  }

  function preparePublishPanel() {
    const galaxy = currentPublishGalaxy();
    if (!galaxy) {
      dom.publishTitle.value = "";
      dom.publishMeta.textContent = "当前没有可发布的星系";
      dom.publishBtn.disabled = true;
      setOnlineNote(dom.publishStatus, "");
      return;
    }
    const count = albumPhotoCount(galaxy);
    dom.publishTitle.value = galaxy.name;
    dom.publishMeta.textContent = `${galaxy.name} · ${count} 张照片 · JPEG 联网副本`;
    dom.publishBtn.disabled = count === 0 || count > 25;
    if (count === 0) {
      setOnlineNote(dom.publishStatus, "这个星系还没有照片", "error");
    } else if (count > 25) {
      setOnlineNote(dom.publishStatus, "单个相册最多发布 25 张照片", "error");
    } else {
      setOnlineNote(dom.publishStatus, "");
    }
  }

  function serializePhotoForUpload(photo, fallbackTitle) {
    if (!photo?.image || typeof photo.image.toDataURL !== "function") {
      throw new Error("有一张照片无法读取");
    }
    const dataUrl = photo.image.toDataURL("image/jpeg", 0.86);
    if (!dataUrl.startsWith("data:image/jpeg;base64,")) {
      throw new Error("照片编码失败");
    }
    return {
      dataUrl,
      title: photo.title || fallbackTitle,
      width: photo.width || photo.image.width,
      height: photo.height || photo.image.height,
      typeLabel: photo.typeLabel || "PHOTO",
      timestamp: photo.timestamp ?? null,
    };
  }

  async function publishCurrentGalaxy() {
    if (online.busy) return;
    if (state.remoteSession) {
      setOnlineNote(dom.publishStatus, "远程相册不能再发布", "error");
      return;
    }
    const galaxy = currentPublishGalaxy();
    if (!galaxy) {
      setOnlineNote(dom.publishStatus, "当前没有可发布的星系", "error");
      return;
    }
    const count = albumPhotoCount(galaxy);
    if (!count) {
      setOnlineNote(dom.publishStatus, "这个星系还没有照片", "error");
      return;
    }
    if (count > 25) {
      setOnlineNote(dom.publishStatus, "单个相册最多发布 25 张照片", "error");
      return;
    }
    const visibility =
      dom.publishVisibility.find((input) => input.checked)?.value || "private";
    const title = dom.publishTitle.value.trim().slice(0, 60) || galaxy.name;
    const photos = [];
    try {
      if (galaxy.star.photo) {
        photos.push(serializePhotoForUpload(galaxy.star.photo, galaxy.name));
      }
      for (const planet of galaxy.planets) {
        photos.push(serializePhotoForUpload(planet, planet.title || "未命名行星"));
      }
    } catch (error) {
      setOnlineNote(dom.publishStatus, error.message, "error");
      return;
    }
    online.busy = true;
    dom.publishBtn.disabled = true;
    setOnlineNote(dom.publishStatus, `正在上传 ${photos.length} 张照片…`);
    try {
      const data = await onlineApi(
        "/api/albums",
        {
          method: "POST",
          body: JSON.stringify({ title, visibility, photos }),
        },
        true,
        120000
      );
      galaxy.onlineId = data.album.id;
      setOnlineNote(
        dom.publishStatus,
        `已发布「${data.album.title}」。可以在“我的发布”里生成限时或永久密钥。`,
        "ok"
      );
      showToast("相册已发布到星云");
      refreshOnlineStats();
      await loadMine();
      window.setTimeout(() => {
        if (online.open) showOnlineTab("mine");
      }, 700);
    } catch (error) {
      setOnlineNote(dom.publishStatus, error.message, "error");
    } finally {
      online.busy = false;
      dom.publishBtn.disabled = false;
    }
  }

  function visibilityText(value) {
    return value === "public" ? "公开" : value === "key" ? "密钥可见" : "私密";
  }

  function formatOnlineDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  async function loadMine() {
    setOnlineNote(dom.mineStatus, "正在读取发布记录…");
    try {
      const data = await onlineApi("/api/mine", {}, true);
      renderMine(data.albums || []);
      setOnlineNote(dom.mineStatus, data.albums?.length ? "" : "还没有发布记录");
      dom.onlineDot.hidden = false;
    } catch (error) {
      setOnlineNote(dom.mineStatus, error.message, "error");
      dom.mineList.replaceChildren();
    }
  }

  function createMineButton(label, className, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `mini-btn ${className || ""}`.trim();
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  }

  function renderMine(albums) {
    dom.mineList.replaceChildren();
    if (!albums.length) {
      const empty = document.createElement("div");
      empty.className = "online-empty";
      empty.textContent = "还没有发布记录。发布当前星屿后，它会出现在这里。";
      dom.mineList.appendChild(empty);
      return;
    }
    for (const album of albums) {
      const item = document.createElement("article");
      item.className = "mine-item";

      const cover = document.createElement("div");
      cover.className = "mine-cover";
      if (album.coverUrl) {
        cover.style.backgroundImage = `url("${onlineResolveUrl(album.coverUrl)}")`;
      }

      const info = document.createElement("div");
      info.className = "mine-info";
      const titleRow = document.createElement("div");
      titleRow.className = "mine-title-row";
      const title = document.createElement("h3");
      title.textContent = album.title;
      const badge = document.createElement("span");
      badge.className = "mine-badge";
      badge.textContent = visibilityText(album.visibility);
      titleRow.append(title, badge);

      const meta = document.createElement("p");
      meta.className = "mine-meta";
      meta.textContent = `${album.photoCount} 张 · 发布 ${formatOnlineDate(album.createdAt)}`;

      const actions = document.createElement("div");
      actions.className = "mine-actions";

      const visibility = document.createElement("select");
      for (const value of ["private", "key", "public"]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = visibilityText(value);
        if (value === album.visibility) option.selected = true;
        visibility.appendChild(option);
      }
      visibility.setAttribute("aria-label", "相册可见性");
      visibility.addEventListener("change", async () => {
        const previous = album.visibility;
        visibility.disabled = true;
        try {
          await onlineApi(
            `/api/albums/${album.id}`,
            {
              method: "PATCH",
              body: JSON.stringify({ visibility: visibility.value }),
            },
            true
          );
          album.visibility = visibility.value;
          badge.textContent = visibilityText(album.visibility);
          showToast(`可见性已改为${visibilityText(album.visibility)}`);
          refreshOnlineStats();
        } catch (error) {
          visibility.value = previous;
          showToast(error.message);
        } finally {
          visibility.disabled = false;
        }
      });

      const open = createMineButton("进入", "is-accent", async () => {
        if (online.busy) return;
        online.busy = true;
        try {
          const data = await onlineApi(`/api/albums/${album.id}`, {}, true);
          online.busy = false;
          await warpToAlbum(data.album, "我的相册");
        } catch (error) {
          online.busy = false;
          showToast(error.message);
        }
      });

      const hours = document.createElement("select");
      for (const [value, label] of [
        [1, "1 小时"],
        [24, "24 小时"],
        [72, "3 天"],
        [168, "7 天"],
      ]) {
        const option = document.createElement("option");
        option.value = String(value);
        option.textContent = label;
        if (value === 24) option.selected = true;
        hours.appendChild(option);
      }
      hours.setAttribute("aria-label", "限时密钥有效期");

      const timed = createMineButton("限时密钥", "", () =>
        createAlbumKey(album, "timed", Number(hours.value))
      );
      const permanent = createMineButton("永久密钥", "", () =>
        createAlbumKey(album, "permanent", null)
      );
      const remove = createMineButton("删除", "is-danger", async () => {
        if (!window.confirm(`删除线上相册「${album.title}」？本地星系不受影响。`)) {
          return;
        }
        try {
          await onlineApi(`/api/albums/${album.id}`, { method: "DELETE" }, true);
          showToast("线上相册已删除");
          await loadMine();
          refreshOnlineStats();
        } catch (error) {
          showToast(error.message);
        }
      });

      actions.append(visibility, open, hours, timed, permanent, remove);

      info.append(titleRow, meta, actions);

      const activeKeys = (album.keys || []).filter(
        (key) =>
          !key.revoked &&
          (!key.expiresAt || Date.parse(key.expiresAt) > Date.now())
      );
      if (activeKeys.length) {
        const keyRow = document.createElement("div");
        keyRow.className = "mine-keys";
        for (const key of activeKeys) {
          const chip = document.createElement("span");
          chip.className = "mine-key";
          const mode = key.mode === "permanent" ? "永久" : `至 ${formatOnlineDate(key.expiresAt)}`;
          chip.textContent = `${key.prefix} · ${mode}`;
          const revoke = document.createElement("button");
          revoke.type = "button";
          revoke.textContent = "撤销";
          revoke.addEventListener("click", () => revokeAlbumKey(album, key));
          chip.appendChild(revoke);
          keyRow.appendChild(chip);
        }
        info.appendChild(keyRow);
      }

      item.append(cover, info);
      dom.mineList.appendChild(item);
    }
  }

  async function createAlbumKey(album, mode, hours) {
    if (online.busy) return;
    online.busy = true;
    try {
      const data = await onlineApi(
        `/api/albums/${album.id}/keys`,
        {
          method: "POST",
          body: JSON.stringify({ mode, hours }),
        },
        true
      );
      showKeyResult(album, data.key, data.keyInfo);
      await loadMine();
    } catch (error) {
      showToast(error.message);
    } finally {
      online.busy = false;
    }
  }

  async function revokeAlbumKey(album, key) {
    try {
      await onlineApi(
        `/api/albums/${album.id}/keys/${key.id}`,
        { method: "DELETE" },
        true
      );
      showToast("密钥已撤销");
      await loadMine();
    } catch (error) {
      showToast(error.message);
    }
  }

  function showKeyResult(album, key, keyInfo) {
    online.keyHold = key;
    dom.keyResultTitle.textContent = `「${album.title}」的密钥`;
    dom.keyValue.textContent = key;
    const expiry =
      keyInfo?.mode === "permanent"
        ? "永久有效"
        : `有效期至 ${formatOnlineDate(keyInfo?.expiresAt)}`;
    dom.keyResultMeta.textContent = `${expiry} · 只显示这一次，请现在复制`;
    dom.keyResult.hidden = false;
    window.setTimeout(() => dom.copyKey.focus({ preventScroll: true }), 40);
  }

  function closeKeyResult() {
    dom.keyResult.hidden = true;
    online.keyHold = "";
    if (online.open) {
      const focusTarget =
        online.tab === "mine" ? dom.refreshMine : dom.closeOnline;
      focusTarget?.focus({ preventScroll: true });
    }
  }

  async function copyOnlineKey() {
    if (!online.keyHold) return;
    try {
      await navigator.clipboard.writeText(online.keyHold);
      dom.keyResultMeta.textContent = "已复制到剪贴板 · 只显示这一次";
      showToast("密钥已复制");
      return;
    } catch {
      // Fall through to the packaged app bridge, then to manual selection.
    }
    try {
      if (window.StellarNative?.copyText) {
        window.StellarNative.copyText(online.keyHold);
        dom.keyResultMeta.textContent = "已复制到剪贴板 · 只显示这一次";
        showToast("密钥已复制");
        return;
      }
    } catch {
      // Use the manual fallback below.
    }
    dom.keyResultMeta.textContent = "浏览器未允许自动复制，请手动选中上面的密钥";
  }

  function loadRemoteImage(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.decoding = "async";
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("远程照片加载失败"));
      image.src = onlineResolveUrl(url);
    });
  }

  async function buildRemoteGalaxy(album) {
    if (!album?.photos?.length) throw new Error("相册没有照片");
    const loaded = await Promise.all(
      album.photos.map(async (photo) => ({
        photo,
        image: await loadRemoteImage(photo.url),
      }))
    );
    const galaxy = makeGalaxy(
      { x: 0, y: 0, z: 0 },
      {
        name: String(album.title || "星云相册").slice(0, 24),
        hue: 204,
      }
    );
    galaxy.remote = true;
    galaxy.onlineId = album.id;
    galaxy.remoteAlbum = album;
    const first = loaded[0];
    const themeAsset = createPhotoAsset(first.image, {
      title: first.photo.title || album.title,
      originalW: first.photo.width || first.image.width,
      originalH: first.photo.height || first.image.height,
      typeLabel: first.photo.typeLabel || "PHOTO",
      timestamp: first.photo.timestamp ?? null,
    });
    setTheme(galaxy, themeAsset);
    for (let i = 1; i < loaded.length; i += 1) {
      const item = loaded[i];
      const asset = createPhotoAsset(item.image, {
        title: item.photo.title || `照片 ${i + 1}`,
        originalW: item.photo.width || item.image.width,
        originalH: item.photo.height || item.image.height,
        typeLabel: item.photo.typeLabel || "PHOTO",
        timestamp: item.photo.timestamp ?? null,
      });
      const planet = makePlanet(asset, galaxy);
      galaxy.planets.push(planet);
    }
    layoutOrbits(galaxy);
    return galaxy;
  }

  function snapshotLocalView() {
    return {
      galaxies: state.galaxies,
      activeGalaxy: state.activeGalaxy,
      viewMode: state.viewMode,
      galaxySerial: state.galaxySerial,
      selected: state.selected,
      centeredPlanet: state.centeredPlanet,
      centeredFromOverview: state.centeredFromOverview,
    };
  }

  function showRemoteAlbum(galaxy, album, label, options = {}) {
    const saved = state.remoteSession
      ? state.remoteSession.saved
      : snapshotLocalView();
    closeIndex();
    closePhotoEditor({ restoreFocus: false });
    closeMoonNote();
    state.remoteSession = {
      saved,
      album,
      label,
    };
    state.galaxies = [galaxy];
    state.activeGalaxy = galaxy;
    state.viewMode = "galaxy";
    state.selected = null;
    state.selectedReveal = 0;
    state.selectedCardBounds = null;
    state.centeredPlanet = null;
    state.centeredFromOverview = false;
    state.hover = null;
    state.moonHoverPlanet = null;
    state.moonNotePlanet = null;
    state.sparks = [];
    document.body.classList.add("is-remote");
    if (options.arriving) document.body.classList.add("is-warp-arriving");
    document.body.classList.remove("is-focused");
    document.body.classList.remove("is-hovering");
    dom.caption.classList.remove("is-visible");
    dom.remoteBar.hidden = false;
    dom.remoteTitle.textContent = album.title;
    dom.remoteMeta.textContent = `${label} · ${album.photoCount || album.photos?.length || 0} 张照片 · 只读`;
    updateDataUI();
    buildIndex();
    const finalDistance = systemViewDistance(galaxy) * 1.08;
    focusGalaxy(galaxy, { distance: finalDistance });
    if (options.entrance) {
      // Ejected from the white hole behind the camera: a passive forward
      // glide toward the system, while the background star layer is lensed.
      const bounds = zoomBounds(null);
      const startDistance = clamp(finalDistance * 7.0, bounds.min, bounds.max);
      cam.target = { ...galaxy.center };
      cam.targetT = { ...galaxy.center };
      cam.dist = startDistance;
      cam.distT = clamp(finalDistance, bounds.min, bounds.max);
      cam.entrance = {
        from: startDistance,
        to: clamp(finalDistance, bounds.min, bounds.max),
        start: performance.now(),
        duration: 2200,
        ease: "out",
      };
      cam.velYaw = 0;
      cam.velPitch = 0;
      cam.autoHoldUntil = performance.now() + 3400;
      frame.cx = view.w / 2;
      frame.cy = view.h / 2;
    }
    if (!options.quiet) showToast(`已进入「${album.title}」· 远程只读`);
  }

  function exitRemoteAlbum() {
    const session = state.remoteSession;
    if (!session) return;
    state.remoteSession = null;
    state.galaxies = session.saved.galaxies;
    state.activeGalaxy = session.saved.activeGalaxy;
    state.galaxySerial = session.saved.galaxySerial;
    state.viewMode = "overview";
    state.selected = null;
    state.selectedReveal = 0;
    state.selectedCardBounds = null;
    state.centeredPlanet = null;
    state.centeredFromOverview = false;
    state.hover = null;
    state.moonHoverPlanet = null;
    state.moonNotePlanet = null;
    document.body.classList.remove("is-remote");
    document.body.classList.remove("is-warp-arriving");
    document.body.classList.remove("is-focused");
    document.body.classList.remove("is-hovering");
    dom.remoteBar.hidden = true;
    dom.caption.classList.remove("is-visible");
    updateDataUI();
    buildIndex();
    focusOverview();
    openOnline("explore");
  }

  function wait(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  const WARP_DURATION = 2400;

  function stopWarpAnimation() {
    window.cancelAnimationFrame(online.warpRaf);
    online.warpRaf = 0;
  }

  function projectWarpSky(dir, snapshot, width, height) {
    const cy = Math.cos(snapshot.yaw);
    const sy = Math.sin(snapshot.yaw);
    let x = dir.x * cy + dir.z * sy;
    let z = -dir.x * sy + dir.z * cy;
    const cp = Math.cos(snapshot.pitch);
    const sp = Math.sin(snapshot.pitch);
    let y = dir.y * cp - z * sp;
    z = dir.y * sp + z * cp;
    if (z <= 0.06) return null;
    const scale = Math.max(380, snapshot.focal || 800) / z;
    return {
      x: width / 2 + x * scale,
      y: height / 2 - y * scale,
      z,
      scale,
    };
  }

  function smootherStep(value) {
    const u = clamp(value, 0, 1);
    return u * u * u * (u * (u * 6 - 15) + 10);
  }

  function drawWarp(now) {
    const canvas2 = dom.warpCanvas;
    const ctx2 = canvas2?.getContext("2d");
    const snapshot = online.warpSnapshot;
    if (!ctx2 || !snapshot) return;
    const rect = canvas2.getBoundingClientRect();
    const rawDpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = clamp(Math.min(rawDpr, 2), 1, 2);
    if (
      canvas2.width !== Math.round(width * dpr) ||
      canvas2.height !== Math.round(height * dpr)
    ) {
      canvas2.width = Math.round(width * dpr);
      canvas2.height = Math.round(height * dpr);
    }
    ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rawU = clamp((now - online.warpStart) / WARP_DURATION, 0, 1);
    // If the remote album is still loading, hold the flight at its peak
    // instead of fading to black. The transition only completes once the
    // target scene is ready.
    const u = online.warpTargetReady ? rawU : Math.min(rawU, 0.84);
    const ease = smootherStep(u);
    const previousEase = smootherStep(
      Math.min(
        u,
        clamp((now - online.warpStart - 17) / WARP_DURATION, 0, 1)
      )
    );
    // Keep most of the current sky on screen so the middle of the flight is
    // a dense star field, not a void.
    const lensPull =
      online.warpLens.active && online.warpLens.pullAt
        ? smoothstep(0, 650, now - online.warpLens.pullAt)
        : 0;
    const zoom = Math.max(0.5, (1 + 2.15 * ease) * (1 - 0.86 * lensPull));
    const previousZoom = Math.max(
      0.5,
      (1 + 2.15 * previousEase) * (1 - 0.86 * lensPull)
    );

    const cx = width / 2;
    const cy = height / 2;
    const focal = Math.max(380, Number(snapshot.focal) || 800);
    // Do not fade the flight to black before the target scene is visible.
    // The opaque warp layer itself crossfades away, so the remote galaxy is
    // already emerging from the dark at its far distance.
    const sceneFade = 1;
    const snapshotFade = 1 - smoothstep(0, 0.14, u);
    const twinkleBase = now / 1000;

    ctx2.fillStyle = "#01020a";
    ctx2.fillRect(0, 0, width, height);

    const haze = ctx2.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, height) * 0.62);
    haze.addColorStop(0, `rgba(98, 193, 255, ${0.08 + ease * 0.1})`);
    haze.addColorStop(0.28, `rgba(65, 76, 176, ${0.06 + ease * 0.05})`);
    haze.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx2.fillStyle = haze;
    ctx2.fillRect(0, 0, width, height);

    // Nebulae come from the view we are leaving, not a generic tunnel.
    for (const nebula of snapshot.nebulae || []) {
      const projected = projectWarpSky(nebula.dir, snapshot, width, height);
      if (!projected) continue;
      const size =
        Math.min(nebula.angular * snapshot.focal * 1.08, Math.max(width, height) * 1.8) *
        (0.92 + ease * 0.5);
      if (size < 36) continue;
      const x = cx + (projected.x - cx) * zoom;
      const y = cy + (projected.y - cy) * zoom;
      if (x + size < 0 || x - size > width || y + size < 0 || y - size > height) continue;
      ctx2.save();
      ctx2.translate(x, y);
      ctx2.rotate(nebula.phase * 0.18 + twinkleBase * 0.0003);
      ctx2.scale(1, 0.7);
      const glow = ctx2.createRadialGradient(0, 0, 0, 0, 0, size);
      glow.addColorStop(0, `hsla(${nebula.hue},58%,58%,${(nebula.alpha + 0.05) * sceneFade})`);
      glow.addColorStop(0.42, `hsla(${nebula.hue},58%,50%,${nebula.alpha * 0.34 * sceneFade})`);
      glow.addColorStop(1, `hsla(${nebula.hue},58%,44%,0)`);
      ctx2.fillStyle = glow;
      ctx2.fillRect(-size, -size, size * 2, size * 2);
      ctx2.restore();
    }

    for (const galaxy of snapshot.galaxies || []) {
      const projected = projectWarpSky(galaxy.dir, snapshot, width, height);
      if (!projected) continue;
      const size = Math.min(galaxy.angular * snapshot.focal * 1.1, 52) * (0.82 + ease * 0.4);
      if (size < 3) continue;
      const x = cx + (projected.x - cx) * zoom;
      const y = cy + (projected.y - cy) * zoom;
      if (x + size < 0 || x - size > width || y + size < 0 || y - size > height) continue;
      ctx2.save();
      ctx2.translate(x, y);
      ctx2.rotate(galaxy.angle);
      ctx2.scale(1, 0.42);
      const glow = ctx2.createRadialGradient(0, 0, 0, 0, 0, size);
      glow.addColorStop(0, `hsla(${galaxy.hue},54%,78%,${galaxy.alpha * sceneFade})`);
      glow.addColorStop(0.35, `hsla(${galaxy.hue},54%,66%,${galaxy.alpha * 0.55 * sceneFade})`);
      glow.addColorStop(1, `hsla(${galaxy.hue},54%,54%,0)`);
      ctx2.fillStyle = glow;
      ctx2.beginPath();
      ctx2.arc(0, 0, size, 0, TAU);
      ctx2.fill();
      ctx2.restore();
    }

    ctx2.globalCompositeOperation = "lighter";

    // True 3D tunnel. Stars are kept in camera-forward coordinates and the
    // camera travels through them; the projected parallax and trail lengths
    // come from perspective depth, not a 2D radial animation.
    {
      const world = online.warp3d;
      if (world) {
        const currentU = u;
        const previousU = Math.min(
          u,
          clamp((now - online.warpStart - 17) / WARP_DURATION, 0, 1)
        );
        const travel = smootherStep(currentU) * world.span * 0.64;
        const previousTravel = smootherStep(previousU) * world.span * 0.64;
        const tunnelFade = 0.34 + smoothstep(0, 0.22, u) * 0.66;
        const span = world.span;
        const near = 240;
        // A slight lateral drift and banking makes the flight read as a camera
        // moving through a volume, not a screen-space radial burst.
        const drift = Math.sin(Math.PI * currentU);
        const camX = Math.sin(currentU * Math.PI * 1.22) * 1450 * drift;
        const camY = Math.sin(currentU * Math.PI * 1.76 + 0.4) * 760 * drift;
        const roll = Math.sin(currentU * Math.PI * 1.08) * 0.022;
        const cosRoll = Math.cos(roll);
        const sinRoll = Math.sin(roll);
        const warpFocal =
          focal *
          (1 - Math.sin(Math.PI * currentU) * 0.10) *
          (1 - 0.62 * lensPull);
        const previousDrift = Math.sin(Math.PI * previousU);
        const previousCamX = Math.sin(previousU * Math.PI * 1.22) * 1450 * previousDrift;
        const previousCamY = Math.sin(previousU * Math.PI * 1.76 + 0.4) * 760 * previousDrift;
        const previousRoll = Math.sin(previousU * Math.PI * 1.08) * 0.022;
        const previousCosRoll = Math.cos(previousRoll);
        const previousSinRoll = Math.sin(previousRoll);
        const previousWarpFocal =
          focal *
          (1 - Math.sin(Math.PI * previousU) * 0.10) *
          (1 - 0.62 * lensPull);
        const maxTrail = Math.min(width, height) * 0.3;
        for (const star of world.stars) {
          const z = near + (((star.z - travel) % span) + span) % span;
          const pz = near + (((star.z - previousTravel) % span) + span) % span;
          if (z < 90) continue;
          const lx = star.x - camX;
          const ly = star.y - camY;
          const rx = lx * cosRoll - ly * sinRoll;
          const ry = lx * sinRoll + ly * cosRoll;
          const inv = warpFocal / z;
          const sx = cx + rx * inv;
          const sy = cy - ry * inv;
          if (sx < -90 || sx > width + 90 || sy < -90 || sy > height + 90) continue;
          const plx = star.x - previousCamX;
          const ply = star.y - previousCamY;
          const prx = plx * previousCosRoll - ply * previousSinRoll;
          const pry = plx * previousSinRoll + ply * previousCosRoll;
          const pInv = previousWarpFocal / pz;
          let px = cx + prx * pInv;
          let py = cy - pry * pInv;
          const wrapped = pz > z + span * 0.5;
          const depthT = clamp(1 - z / span, 0, 1);
          const size = Math.max(
            0.38,
            Math.min(3.8, star.size * clamp(inv * 13, 0.3, 2.2))
          );
          const twinkle = reduceMotion
            ? 0.92
            : 0.82 + Math.sin(now * 0.0009 + star.twinkle) * 0.14;
          const [r, g, b] = STAR_PALETTE[star.color] || STAR_PALETTE[0];
          const alpha = (0.22 + depthT * 0.68) * twinkle * tunnelFade;
          if (!wrapped) {
            const dx = sx - px;
            const dy = sy - py;
            const length = Math.hypot(dx, dy);
            if (length > 0.2) {
              if (length > maxTrail) {
                px = sx - (dx / length) * maxTrail;
                py = sy - (dy / length) * maxTrail;
              }
              ctx2.globalAlpha = alpha * 0.8;
              ctx2.strokeStyle = `rgb(${r},${g},${b})`;
              ctx2.lineWidth = Math.max(0.45, size * 0.72);
              ctx2.beginPath();
              ctx2.moveTo(px, py);
              ctx2.lineTo(sx, sy);
              ctx2.stroke();
            }
          }
          if (z < 5200) {
            ctx2.globalAlpha = alpha * 0.18;
            ctx2.fillStyle = `rgb(${r},${g},${b})`;
            ctx2.beginPath();
            ctx2.arc(sx, sy, size * 2.8, 0, TAU);
            ctx2.fill();
          }
          ctx2.globalAlpha = alpha;
          ctx2.fillStyle = `rgb(${r},${g},${b})`;
          ctx2.beginPath();
          ctx2.arc(sx, sy, size, 0, TAU);
          ctx2.fill();
        }
      }
    }

    const drawStreak = (star) => {
      const projected = projectWarpSky(star.dir, snapshot, width, height);
      if (!projected) return;
      const x = cx + (projected.x - cx) * zoom;
      const y = cy + (projected.y - cy) * zoom;
      const px = cx + (projected.x - cx) * previousZoom;
      const py = cy + (projected.y - cy) * previousZoom;
      if (
        (x < -80 && px < -80) ||
        (x > width + 80 && px > width + 80) ||
        (y < -80 && py < -80) ||
        (y > height + 80 && py > height + 80)
      ) {
        return;
      }
      const [r, g, b] = STAR_PALETTE[star.colorIndex] || STAR_PALETTE[0];
      const speed = Math.hypot(x - px, y - py);
      const alpha =
        (star.alpha || 0.45) *
        sceneFade *
        snapshotFade *
        clamp(0.22 + speed / 110, 0.18, 1);
      ctx2.globalAlpha = alpha;
      ctx2.strokeStyle = `rgb(${r},${g},${b})`;
      ctx2.lineWidth = Math.max(0.5, (star.size || 0.7) * (0.55 + Math.min(1.6, speed / 120)));
      ctx2.beginPath();
      ctx2.moveTo(px, py);
      ctx2.lineTo(x, y);
      ctx2.stroke();
      if (speed < 5) {
        ctx2.globalAlpha = alpha * 0.9;
        ctx2.fillStyle = `rgb(${r},${g},${b})`;
        ctx2.beginPath();
        ctx2.arc(x, y, Math.max(0.5, star.size || 0.7), 0, TAU);
        ctx2.fill();
      }
    };

    for (const star of snapshot.background || []) drawStreak(star);
    for (const star of snapshot.bright || []) drawStreak(star);

    // The navigable stars are the brightest points in the current view; keep
    // them readable while they streak outward.
    for (const star of snapshot.albums || []) {
      const projected = projectWarpSky(star.dir, snapshot, width, height);
      if (!projected) continue;
      const x = cx + (projected.x - cx) * zoom;
      const y = cy + (projected.y - cy) * zoom;
      if (x < -100 || x > width + 100 || y < -100 || y > height + 100) continue;
      const sprite = starField?.sprites?.[star.colorIndex];
      const size = Math.max(2.2, (star.size || 0.9) * (2.2 + ease * 3.2));
      ctx2.globalAlpha = 0.48 * sceneFade * snapshotFade;
      if (sprite) {
        ctx2.drawImage(sprite, x - size * 2.6, y - size * 2.6, size * 5.2, size * 5.2);
      }
      ctx2.globalAlpha = 0.9 * sceneFade * snapshotFade;
      ctx2.fillStyle = "rgba(245,252,255,0.92)";
      ctx2.beginPath();
      ctx2.arc(x, y, size, 0, TAU);
      ctx2.fill();
    }
    if (online.warpTargetReady) {
      const lockStart = Math.max(online.warpLockAt, online.warpStart + 720);
      const lockProgress = clamp((now - lockStart) / 900, 0, 1);
      const lock = smootherStep(lockProgress);
      const pulse = 0.86 + Math.sin(now * 0.004) * 0.12;
      const radius = 92 - lock * 48;
      ctx2.globalCompositeOperation = "lighter";
      const targetGlow = 5 + lock * 30;
      const sprite = starField?.sprites?.[2] || starField?.sprites?.[0];
      if (sprite) {
        ctx2.globalAlpha = (0.18 + lock * 0.35) * pulse;
        ctx2.drawImage(
          sprite,
          cx - targetGlow,
          cy - targetGlow,
          targetGlow * 2,
          targetGlow * 2
        );
      }
      ctx2.globalAlpha = (0.18 + lock * 0.55) * pulse;
      ctx2.strokeStyle = "rgba(185, 242, 255, 0.95)";
      ctx2.lineWidth = 1;
      ctx2.beginPath();
      ctx2.arc(cx, cy, radius, 0, TAU);
      ctx2.stroke();
      // Four corner brackets, opening as the target is acquired.
      const bracket = 14 + lock * 12;
      for (let i = 0; i < 4; i += 1) {
        const angle = i * (Math.PI / 2) + Math.PI / 4;
        const bx = cx + Math.cos(angle) * radius;
        const by = cy + Math.sin(angle) * radius;
        ctx2.beginPath();
        ctx2.moveTo(bx - Math.cos(angle) * bracket, by);
        ctx2.lineTo(bx, by);
        ctx2.lineTo(bx, by - Math.sin(angle) * bracket);
        ctx2.stroke();
      }
      ctx2.globalAlpha = (0.12 + lock * 0.2) * pulse;
      ctx2.beginPath();
      ctx2.moveTo(cx - radius * 0.42, cy);
      ctx2.lineTo(cx + radius * 0.42, cy);
      ctx2.moveTo(cx, cy - radius * 0.42);
      ctx2.lineTo(cx, cy + radius * 0.42);
      ctx2.stroke();
    }
    ctx2.globalCompositeOperation = "source-over";
    ctx2.globalAlpha = 1;
    online.warpRaf = window.requestAnimationFrame(drawWarp);
  }

  function ensureWarpField() {
    if (online.warp3d) return;
    const warpRand = mulberry32(0x9e3779b9);
    const count = window.innerWidth < 760 ? 1100 : 2100;
    const span = 90000;
    online.warp3d = {
      span,
      stars: Array.from({ length: count }, () => {
        const depth = 1200 + warpRand() * (span - 1600);
        const spread = depth * (0.72 + warpRand() * 0.22);
        const angle = warpRand() * TAU;
        const radius = Math.sqrt(warpRand()) * spread;
        return {
          x: Math.cos(angle) * radius,
          y: Math.sin(angle) * radius,
          z: depth,
          size: 0.42 + Math.pow(warpRand(), 1.8) * 1.8,
          color: Math.floor(warpRand() * STAR_PALETTE.length),
          twinkle: warpRand() * TAU,
        };
      }),
    };
  }

  function startWarpAnimation() {
    stopWarpAnimation();
    const camera = online.camera;
    online.warpTargetReady = false;
    online.warpLockAt = 0;
    online.warpStart = performance.now();
    ensureWarpField();
    online.warpSnapshot = {
      yaw: camera.yaw,
      pitch: camera.pitch,
      focal: camera.focal || Math.max(380, Math.min(window.innerWidth, window.innerHeight)),
      background: online.backgroundStars || [],
      bright: online.brightFieldStars || [],
      albums: online.stars || [],
      nebulae: online.nebulae || [],
      galaxies: online.distantGalaxies || [],
    };
    online.warpRaf = window.requestAnimationFrame(drawWarp);
  }

  function buildBlackHoleLensMap(strength = "normal") {
    const strong = strength === "strong";
    const size = 256;
    const map = document.createElement("canvas");
    map.width = size;
    map.height = size;
    const mctx = map.getContext("2d");
    if (!mctx) return;
    const image = mctx.createImageData(size, size);
    const data = image.data;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const nx = (x / size) * 2 - 1;
        const ny = (y / size) * 2 - 1;
        const r = Math.hypot(nx, ny);
        const edge = smoothstep(0.05, 1.12, r);
        const pull = edge * (strong ? 2.05 : 1.65);
        const collapse = edge * edge * (strong ? 0.50 : 0.0);
        // No cross-axis swirl: the scene collapses radially like a balloon
        // losing air, with a vertical sag and a few non-rotating wrinkles.
        const wrinkle = Math.sin(r * 13.0 + ny * 2.4) * edge * edge * (strong ? 0.26 : 0.04);
        const sag = edge * edge * (strong ? 0.36 : 0.0);
        // A low-frequency field that is non-zero at the centre, so the
        // displacement covers the whole frame instead of only the rim.
        const frameX = strong ? Math.sin((nx + 1) * 2.7 + (ny - 1) * 1.9) * 0.10 : 0;
        const frameY = strong ? Math.cos((ny + 1) * 2.2 - (nx + 1) * 1.8) * 0.10 : 0;
        const dx = -nx * (pull + collapse + wrinkle) + frameX;
        const dy = -ny * (pull + collapse - wrinkle) + sag + frameY;
        const i = (y * size + x) * 4;
        data[i] = Math.max(0, Math.min(255, 128 + dx * 127));
        data[i + 1] = Math.max(0, Math.min(255, 128 + dy * 127));
        data[i + 2] = 128;
        data[i + 3] = 255;
      }
    }
    mctx.putImageData(image, 0, 0);
    dom.blackholeMap.setAttribute("href", map.toDataURL("image/png"));
  }

  function ensureWarpLensMap() {
    if (dom.blackholeMap.getAttribute("href")) return;
    buildBlackHoleLensMap("normal");
  }

  function warmWarpAssets() {
    ensureWarpField();
    ensureWarpLensMap();
  }

  function startWarpLens() {
    const lens = online.warpLens;
    lens.active = true;
    lens.start = performance.now();
    lens.pullAt = 0;
    lens.revealAt = 0;
    ensureWarpLensMap();
    dom.blackholeDisplace.setAttribute("scale", "0");
    // Apply the lens to the old warp canvas and the new scene canvases, so the
    // handoff happens while the periphery is already bent.
    document.body.classList.add("is-warp-lensing");
    window.cancelAnimationFrame(lens.raf);
    lens.raf = window.requestAnimationFrame(animateWarpLens);
  }

  function animateWarpLens(now) {
    const lens = online.warpLens;
    if (!lens.active) return;
    // The pre-entry fold keeps its original, restrained strength.
    // The post-entry balloon pop is a GPU transform animation in CSS.
    // Stop the SVG displacement loop as soon as the handoff starts.
    if (lens.revealAt) {
      lens.raf = 0;
      return;
    }
    dom.blackholeDisplace.setAttribute("scale", "520");
    lens.raf = window.requestAnimationFrame(animateWarpLens);
  }

  function stopWarpLens() {
    const lens = online.warpLens;
    lens.active = false;
    window.cancelAnimationFrame(lens.raf);
    window.cancelAnimationFrame(lens.postRaf);
    dom.blackholeDisplace?.setAttribute("scale", "0");
    document.body.classList.remove("is-warp-lensing", "is-scene-lensing");
  }

  function startPostGravityLens() {
    const lens = online.warpLens;
    ensureWarpLensMap();
    lens.postStart = performance.now();
    lens.postRaf = 0;
    dom.blackholeDisplace.setAttribute("scale", "1500");
    const animate = (now) => {
      if (!lens.active) return;
      const t = clamp((now - lens.postStart) / 2100, 0, 1);
      const release = 1 - Math.pow(1 - t, 3);
      dom.blackholeDisplace.setAttribute(
        "scale",
        (1500 * (1 - release)).toFixed(1)
      );
      if (t < 1) lens.postRaf = window.requestAnimationFrame(animate);
    };
    lens.postRaf = window.requestAnimationFrame(animate);
  }

  async function warpToAlbum(album, label) {
    if (online.busy) return;
    if (!album?.photos?.length) {
      showToast("相册没有可显示的照片");
      return;
    }
    online.busy = true;
    dom.warp.hidden = false;
    dom.warp.setAttribute("aria-hidden", "false");
    dom.warp.classList.remove("is-fading");
    dom.warpField.classList.remove("is-collapsing");
    stopWarpLens();
    startWarpAnimation();
    startWarpLens();
    try {
      const startedAt = performance.now();
      const galaxy = await buildRemoteGalaxy(album);
      online.warpTargetReady = true;
      online.warpLockAt = performance.now();
      const remaining = WARP_DURATION - (performance.now() - startedAt);
      if (remaining > 0) await wait(remaining + 60);

      // Black-hole handoff: the event horizon grows while an SVG displacement
      // lens pulls and swirls the periphery of the real view. The scene swaps
      // behind the horizon, then the lens unwinds and the destination appears.
      // The remote chrome is delayed so the UI does not pop in at the cut.
      // Pull-back handoff: widen the field of view under maximum lensing so
      // more of the curved star field is visible, then swap to the real scene
      // while it is still far away and let the lens unwind as it approaches.
      online.warpLens.pullAt = performance.now();
      await wait(520);
      // Fold the whole opaque warp field into the central point. The warp
      // layer keeps its black background, so the guide page cannot show.
      dom.warpField.classList.add("is-collapsing");
      await wait(320);

      online.warpLens.revealAt = performance.now();
      startPostGravityLens();
      document.body.classList.add("is-scene-lensing");
      burstEntrySparkles();
      stopWarpAnimation();
      closeOnline();
      showRemoteAlbum(galaxy, album, label, {
        entrance: true,
        arriving: true,
        quiet: true,
      });
      // Hold the point for two frames while the real scene paints, then let
      // the real camera rush in from its far start distance.
      await wait(60);
      dom.warp.hidden = true;
      dom.warp.setAttribute("aria-hidden", "true");
      dom.warp.classList.remove("is-fading");
      await wait(2280);
      stopWarpLens();
      document.body.classList.remove("is-warp-arriving");
      showToast(`已进入「${album.title}」· 远程只读`);
    } catch (error) {
      stopWarpAnimation();
      dom.warp.hidden = true;
      dom.warp.setAttribute("aria-hidden", "true");
      dom.warp.classList.remove("is-fading");
      dom.warpField.classList.remove("is-collapsing");
      stopWarpLens();
      document.body.classList.remove("is-warp-arriving");
      setOnlineNote(dom.keyNote, error.message, "error");
      setOnlineStatus("跃迁失败", "error");
      showToast(error.message);
    } finally {
      online.busy = false;
      dom.randomAlbumBtn.disabled = false;
      dom.unlockKeyBtn.disabled = false;
    }
  }

  function isQuickKeyOpen() {
    return dom.onlinePanel.classList.contains("is-key-open");
  }

  function startOnlineImmersive() {
    if (!online.open || online.tab !== "explore") return;
    if (online.immersive) return;
    online.hint = false;
    online.immersive = true;
    closeQuickKey(false);
    hideOnlineHud(false);
    dom.onlinePanel.classList.add("is-immersive");
  }

  function revealOnlineHud() {
    if (!online.open || online.tab !== "explore") return;
    if (!online.immersive) startOnlineImmersive();
    online.hud = true;
    dom.onlinePanel.classList.add("is-hud");
    dom.onlineHud.setAttribute("aria-hidden", "false");
  }

  function hideOnlineHud(closeKey = true) {
    online.hud = false;
    dom.onlinePanel.classList.remove("is-hud");
    dom.onlineHud.setAttribute("aria-hidden", "true");
    if (closeKey) closeQuickKey(false);
  }

  function openQuickKey() {
    if (!online.open || online.tab !== "explore") return;
    if (!online.immersive) startOnlineImmersive();
    revealOnlineHud();
    dom.onlinePanel.classList.add("is-key-open");
    window.setTimeout(() => dom.keyInput.focus({ preventScroll: true }), 80);
  }

  function closeQuickKey(focus = true) {
    dom.onlinePanel.classList.remove("is-key-open");
    if (focus && online.hud) {
      dom.onlineKeyBtn.focus({ preventScroll: true });
    }
  }

  function handleOnlineTap(clientX, clientY) {
    if (online.busy) return;
    if (online.tab !== "explore") return;
    if (onlineStarAt(clientX, clientY)) {
      randomPublicAlbum();
      return;
    }
    if (isQuickKeyOpen()) closeQuickKey(false);
    if (!online.immersive) startOnlineImmersive();
    revealOnlineHud();
  }

  function onOnlinePointerDown(event) {
    if (!online.open || online.tab !== "explore") return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (online.drag) return;
    online.drag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      moved: false,
    };
    online.dragging = true;
    hideCursorAura();
    dom.onlinePanel.classList.add("is-dragging");
    dom.onlineCanvas.style.cursor = "var(--cursor-star-drag)";
    try {
      dom.onlineCanvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best effort.
    }
    event.preventDefault();
  }

  function onOnlinePointerMove(event) {
    if (!online.open) return;
    const rect = dom.onlineCanvas.getBoundingClientRect();
    online.pointer.x = (event.clientX - rect.left) / Math.max(1, rect.width);
    online.pointer.y = (event.clientY - rect.top) / Math.max(1, rect.height);
    const drag = online.drag;
    if (!drag || drag.id !== event.pointerId) {
      const hit = onlineStarAt(event.clientX, event.clientY);
      dom.onlineCanvas.style.cursor = hit ? "var(--cursor-star-hover)" : "var(--cursor-star)";
      setCursorAura(Boolean(hit), hit?.star, event.clientX, event.clientY);
      return;
    }
    const dx = event.clientX - drag.lastX;
    const dy = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    const travel = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
    if (!drag.moved && travel > 6) {
      drag.moved = true;
      startOnlineImmersive();
      hideOnlineHud();
    }
    if (!drag.moved) return;
    const factor = 0.0027;
    online.camera.yaw -= dx * factor;
    online.camera.pitch = clamp(
      online.camera.pitch + dy * factor * 0.82,
      -1.18,
      1.18
    );
    online.camera.velYaw = -dx * factor * 24;
    online.camera.velPitch = dy * factor * 0.82 * 24;
    dom.onlineCanvas.style.cursor = "var(--cursor-star-drag)";
    event.preventDefault();
  }

  function onOnlinePointerUp(event) {
    const drag = online.drag;
    if (!drag || drag.id !== event.pointerId) return;
    const moved = drag.moved;
    const x = event.clientX;
    const y = event.clientY;
    online.drag = null;
    online.dragging = false;
    dom.onlinePanel.classList.remove("is-dragging");
    try {
      dom.onlineCanvas.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore.
    }
    if (!moved) handleOnlineTap(x, y);
    else {
      const hit = onlineStarAt(x, y);
      dom.onlineCanvas.style.cursor = hit ? "var(--cursor-star-hover)" : "var(--cursor-star)";
    }
    event.preventDefault();
  }

  function onOnlinePointerCancel(event) {
    if (!online.drag || online.drag.id !== event.pointerId) return;
    online.drag = null;
    online.dragging = false;
    dom.onlinePanel.classList.remove("is-dragging");
    dom.onlineCanvas.style.cursor = "var(--cursor-star)";
  }

  function initOnline() {
    dom.onlineBtn?.addEventListener("click", () => openOnline("explore"));
    dom.closeOnline?.addEventListener("click", closeOnline);
    dom.onlineTabs.forEach((button) => {
      button.addEventListener("click", () => showOnlineTab(button.dataset.onlineTab));
    });
    dom.randomAlbumBtn?.addEventListener("click", randomPublicAlbum);
    dom.keyForm?.addEventListener("submit", unlockWithKey);
    dom.refreshMine?.addEventListener("click", loadMine);
    dom.publishBtn?.addEventListener("click", publishCurrentGalaxy);
    dom.leaveRemote?.addEventListener("click", exitRemoteAlbum);
    dom.copyKey?.addEventListener("click", copyOnlineKey);
    dom.closeKeyResult?.addEventListener("click", closeKeyResult);
    dom.onlineExitBtn?.addEventListener("click", closeOnline);
    dom.onlineKeyBtn?.addEventListener("click", openQuickKey);
    dom.closeQuickKey?.addEventListener("click", () => closeQuickKey());
    dom.saveServerUrl?.addEventListener("click", saveServerUrl);
    dom.onlineCanvas?.addEventListener("pointerdown", onOnlinePointerDown);
    dom.onlineCanvas?.addEventListener("pointermove", onOnlinePointerMove);
    dom.onlineCanvas?.addEventListener("pointerup", onOnlinePointerUp);
    dom.onlineCanvas?.addEventListener("pointercancel", onOnlinePointerCancel);
    dom.onlineCanvas?.addEventListener("pointerleave", hideCursorAura);
    window.addEventListener("resize", () => {
      if (online.open) {
        resizeOnlineCanvas();
        online.starHits = [];
      }
    });
    dom.onlineDot.hidden = true;
  }

  function initEvents() {
    dom.addBtn.addEventListener("click", () => dom.fileInput.click());
    dom.indexAdd.addEventListener("click", () => {
      if (state.remoteSession) return;
      closeIndex();
      window.setTimeout(() => dom.fileInput.click(), 120);
    });
    dom.fileInput.addEventListener("change", () => {
      handleFiles(dom.fileInput.files).finally(() => {
        dom.fileInput.value = "";
      });
    });

    dom.autoBtn.addEventListener("click", () => setAuto(!state.auto));
    dom.infoBtn.addEventListener("click", () =>
      setInfoVisible(!state.showInfo)
    );
    dom.capEdit.addEventListener("click", openPhotoEditor);
    dom.moonNoteClose.addEventListener("click", closeMoonNote);
    dom.editForm.addEventListener("submit", savePhotoEdits);
    dom.saveEditBtn.addEventListener("click", savePhotoEdits);
    dom.editForm.addEventListener("keydown", (event) => {
      if (
        event.key === "Enter" &&
        event.target instanceof HTMLElement &&
        event.target.tagName !== "TEXTAREA"
      ) {
        event.preventDefault();
        savePhotoEdits();
      }
    });
    dom.closeEdit.addEventListener("click", () => closePhotoEditor());
    dom.editPanel.querySelectorAll("[data-close-edit]").forEach((node) => {
      node.addEventListener("click", () => closePhotoEditor());
    });
    dom.deletePhotoBtn.addEventListener("click", armOrDeleteEditedPhoto);
    dom.replacePhotoBtn.addEventListener("click", beginPhotoReplace);
    dom.replaceInput.addEventListener("change", () => {
      const body = state.pendingReplaceBody;
      const file = dom.replaceInput.files?.[0];
      if (body && file) {
        replacePhotoForBody(body, file);
      } else {
        state.pendingReplaceBody = null;
        dom.replaceInput.value = "";
      }
    });
    dom.indexBtn.addEventListener("click", () => {
      if (state.indexOpen) closeIndex();
      else openIndex();
    });
    dom.closeIndex.addEventListener("click", closeIndex);
    dom.newGalaxyBtn.addEventListener("click", () => {
      closeIndex();
      createGalaxyNearActive();
    });
    dom.clearAll.addEventListener("click", armClear);
    dom.capBack.addEventListener("click", returnToGalaxy);
    dom.recenter.addEventListener("click", () => focusOverview());
    dom.prevBtn.addEventListener("click", () => stepPlanet(-1));
    dom.nextBtn.addEventListener("click", () => stepPlanet(1));
    dom.zoomIn.addEventListener("click", () => zoomByDirection(1));
    dom.zoomOut.addEventListener("click", () => zoomByDirection(-1));

    dom.indexPanel.addEventListener("click", (event) => {
      if (event.target.closest("[data-close-index]")) {
        closeIndex();
        return;
      }
      const head = event.target.closest(".galaxy-head");
      if (head) {
        const galaxy = state.galaxies.find(
          (g) => g.id === Number(head.dataset.galaxyId)
        );
        if (galaxy) {
          closeIndex();
          focusGalaxy(galaxy);
        }
        return;
      }
      const card = event.target.closest(".body-card");
      if (!card) return;
      const galaxy = state.galaxies.find(
        (g) => g.id === Number(card.dataset.galaxyId)
      );
      if (!galaxy) return;
      if (card.dataset.bodyType === "star") {
        closeIndex();
        if (galaxy.star.photo) selectStar(galaxy.star, { close: false });
        else focusGalaxy(galaxy);
        return;
      }
      const planet = galaxy.planets.find(
        (p) => p.id === Number(card.dataset.bodyId)
      );
      if (planet) {
        closeIndex();
        centerPlanet(planet);
      }
    });

    window.addEventListener("resize", resize);
    if (typeof ResizeObserver !== "undefined") {
      const resizeObserver = new ResizeObserver(() => resize());
      resizeObserver.observe(document.documentElement);
    }
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", resize);
    }

    window.addEventListener("keydown", (event) => {
      if (state.editOpen) {
        if (event.key === "Escape") {
          event.preventDefault();
          closePhotoEditor();
        }
        return;
      }
      if (!dom.keyResult.hidden) {
        if (event.key === "Escape") closeKeyResult();
        return;
      }
      if (online.open) {
        if (event.key === "Escape") {
          if (isQuickKeyOpen()) closeQuickKey();
          else closeOnline();
        }
        return;
      }
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === "Escape") {
        if (state.indexOpen) closeIndex();
        else if (state.moonNotePlanet) closeMoonNote();
        else if (state.centeredPlanet) {
          if (state.centeredFromOverview) focusOverview();
          else if (state.activeGalaxy) focusGalaxy(state.activeGalaxy);
        } else if (state.selected) {
          returnToGalaxy();
        } else if (state.remoteSession) {
          exitRemoteAlbum();
        } else if (state.viewMode === "galaxy") {
          focusOverview();
        }
        return;
      }
      if (state.indexOpen) return;
      if (event.key === " " || event.code === "Space") {
        event.preventDefault();
        setAuto(!state.auto);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        stepPlanet(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        stepPlanet(1);
      } else if (event.key === "+" || event.key === "=") {
        zoomByDirection(1);
      } else if (event.key === "-" || event.key === "_") {
        zoomByDirection(-1);
      } else if (event.key === "0" || event.key === "Home") {
        focusOverview();
      } else if (event.key.toLowerCase() === "i") {
        openIndex();
      }
    });

    window.addEventListener("dragover", (event) => {
      if (!event.dataTransfer) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    });
    window.addEventListener("drop", (event) => {
      event.preventDefault();
      if (event.dataTransfer && event.dataTransfer.files.length) {
        handleFiles(event.dataTransfer.files);
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) state.last = performance.now();
    });
  }

  // ---------------------------------------------------------------------------
  // Resize / boot
  // ---------------------------------------------------------------------------

  function resize() {
    const { w, h } = contentSize();
    const rawDpr = window.devicePixelRatio || 1;
    const pixelBudgetDpr = Math.sqrt(4200000 / Math.max(1, w * h));
    const quality = clamp(view.qualityScale || 1, 0.7, 1);
    const dpr = clamp(Math.min(rawDpr, 2, pixelBudgetDpr) * quality, 0.7, 2);
    view.w = w;
    view.h = h;
    view.dpr = dpr;
    view.focal = (h * 0.5) / Math.tan(FOV * 0.5);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (backdropCanvas && bctx) {
      backdropCanvas.width = Math.round(w * dpr);
      backdropCanvas.height = Math.round(h * dpr);
      backdropCanvas.style.width = `${w}px`;
      backdropCanvas.style.height = `${h}px`;
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (starGlCanvas) {
      starGlCanvas.width = Math.round(w * dpr);
      starGlCanvas.height = Math.round(h * dpr);
      starGlCanvas.style.width = `${w}px`;
      starGlCanvas.style.height = `${h}px`;
    }

    // A preview pane can expand long after the first paint without emitting
    // a reliable window resize event. Rebuild the framing immediately so the
    // scene never stays anchored to a stale, smaller viewport.
    if (state.viewMode === "overview") {
      const holdingZoom = state.userZoomed && performance.now() < (state.zoomLockUntil || 0);
      if (!holdingZoom) {
        const center = overviewCenter();
        frame.cx = view.w / 2;
        frame.cy = view.h / 2;
        cam.target = { ...center };
        cam.targetT = { ...center };
      }
      const bounds = zoomBounds(null);
      if (state.userZoomed) {
        cam.distT = clamp(cam.distT, bounds.min, bounds.max);
        cam.dist = clamp(cam.dist, bounds.min, bounds.max);
      } else {
        cam.distT = clamp(overviewDistance(), bounds.min, bounds.max);
        cam.dist = cam.distT;
      }
    } else if (!state.selected) {
      frame.cx = view.w / 2;
      frame.cy = view.h / 2;
      if (state.activeGalaxy) {
        cam.target = { ...state.activeGalaxy.center };
        cam.targetT = { ...state.activeGalaxy.center };
      }
      const bounds = zoomBounds();
      cam.distT = clamp(cam.distT, bounds.min, bounds.max);
      cam.dist = clamp(cam.dist, bounds.min, bounds.max);
    } else {
      const layout = focusLayout();
      frame.cx = layout.cx;
      frame.cy = layout.cy;
      const target =
        state.selected.type === "star"
          ? state.selected.galaxy.center
          : state.selected.pos;
      cam.target = { ...target };
      cam.targetT = { ...target };
      const bounds = zoomBounds();
      cam.distT = clamp(cam.distT, bounds.min, bounds.max);
      cam.dist = clamp(cam.dist, bounds.min, bounds.max);
    }
  }

  function syncViewportSize() {
    const { w, h } = contentSize();
    if (Math.abs(w - view.w) > 1 || Math.abs(h - view.h) > 1) {
      resize();
    }
  }

  async function boot() {
    resize();
    buildStarField();
    initGpuStars();
    initEvents();
    // The bundled Node server can start a fraction after the WebView.
    // Retry before creating a fresh galaxy; otherwise the blank initial galaxy
    // can overwrite a valid local-gallery.json on close.
    let restoreResult = "error";
    for (let attempt = 0; attempt < 24; attempt += 1) {
      restoreResult = await restoreLocalGallery();
      if (restoreResult !== "error") break;
      await new Promise((resolve) => window.setTimeout(resolve, 250));
    }
    if (!state.galaxies.length) makeInitialGalaxy();
    localGalleryReady = restoreResult === "restored" || restoreResult === "empty";
    if (localGalleryReady) scheduleLocalGallerySave();
    state.viewMode = "overview";
    const center = overviewCenter();
    const distance = overviewDistance();
    cam.dist = distance * 1.16;
    cam.distT = distance;
    cam.target = { ...center };
    cam.targetT = { ...center };
    frame.cx = view.w / 2;
    frame.cy = view.h / 2;
    state.last = performance.now();
    updateDataUI();
    buildIndex();
    initOnline();
    requestAnimationFrame(render);
    const warm = () => warmWarpAssets();
    if ("requestIdleCallback" in window) {
      requestIdleCallback(warm, { timeout: 2500 });
    } else {
      window.setTimeout(warm, 1200);
    }
  }

  boot();
})();
