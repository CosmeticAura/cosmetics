const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));

// Apps that open from a web address: name, address, icon. "text" in Edit Widget picks and orders them.
const APPS = {
  instagram: ["Instagram", "https://www.instagram.com/", "camera"],
  tiktok: ["TikTok", "https://www.tiktok.com/", "music-note"],
  youtube: ["YouTube", "https://www.youtube.com/", "play-circle"],
  pinterest: ["Pinterest", "https://www.pinterest.com/", "push-pin"],
  maps: ["Maps", "https://maps.apple.com/", "map-trifold"],
  gmail: ["Gmail", "https://mail.google.com/", "envelope"],
  amazon: ["Amazon", "https://www.amazon.com/", "shopping-cart"],
  netflix: ["Netflix", "https://www.netflix.com/", "film-strip"],
  facebook: ["Facebook", "https://www.facebook.com/", "users"],
  snapchat: ["Snapchat", "https://www.snapchat.com/", "ghost"],
  claude: ["Claude", "https://claude.ai/", "sparkle"],
  x: ["X", "https://x.com/", "chat-circle-text"],
  threads: ["Threads", "https://www.threads.com/", "chats-circle"],
  linkedin: ["LinkedIn", "https://www.linkedin.com/", "briefcase"],
  chatgpt: ["ChatGPT", "https://chatgpt.com/", "chat-dots"],
  discord: ["Discord", "https://discord.com/app", "headset"],
  notion: ["Notion", "https://www.notion.so/", "note"],
  notioncal: ["Notion Cal", "https://calendar.notion.so/", "calendar-dots"],
  calendar: ["Calendar", "https://calendar.google.com/", "calendar"],
  spotify: ["Spotify", "https://open.spotify.com/", "music-notes"],
  sephora: ["Sephora", "https://www.sephora.com/", "shopping-bag"],
  target: ["Target", "https://www.target.com/", "target"],
};
const DJ = "https://open.spotify.com/playlist/37i9dQZF1EYkqdzj48dyYq";
APPS.notioncalendar = APPS.notioncal;
// iOS opens these from no web address, so they get no key.
const CLOSED = ["messages", "imessage", "phone", "camera", "photos", "facetime", "settings", "clock", "notes", "mail", "safari", "wallet", "health", "weather", "reminders", "findmy"];
// A name that is not in APPS: its own site, which opens the app if it is installed, with its first letter as the key.
const appsOf = text => {
  const pick = s => String(s ?? "").split(/[,;\n]+/).map(n => n.trim()).map(n => [n, n.toLowerCase().replace(/[^a-z0-9]/g, "")]).filter(([, k], i, all) => k && !CLOSED.includes(k) && all.findIndex(o => o[1] === k) === i)
    .map(([n, k]) => (Object.hasOwn(APPS, k) ? APPS[k] : [n, "https://www." + k.slice(0, 40) + ".com/", null]));
  const mine = pick(text);
  return mine.length ? mine : pick(widget.settings.text.default);
};

// The colors of the wallpaper: matte black, charcoal and white, the same in light and dark mode.
// The fills are see-through white, so that words on them stay readable when iOS tints the Home Screen.
const white = opacity => ({ color: "#FFFFFF", opacity });
const ground = "#0E0E0F", ink = "#FFFFFF", block = white(0.11), accent = white(0.45), plateFill = white(0.18), strong = white(0.3);
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const wet = c => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;

// What to wear, from the next 10 hours: feels-like below 15 °C is heavy, a rain chance of 50% or more is an umbrella.
const adviceOf = ctx => {
  const w = ctx.state.w, unit = w?.unit === "celsius" ? "°C" : "°F", next = w ? w.hours.filter(h => h.at > ctx.now - 3600000).slice(0, 10) : [];
  if (!next.length) return null;
  const now = next[0], fresh = ctx.now - w.at < 3600000, temp = fresh ? w.temp : now.temp, c = v => (w.unit === "celsius" ? v : (v - 32) / 1.8);
  const rain = Math.max(...next.map(h => h.rain ?? 0)), umbrella = rain >= 50 || next.some(h => wet(h.code)), heavy = c(Math.min(...next.map(h => h.feels))) < 15;
  return { next, umbrella, heavy, rain, icon: umbrella ? "umbrella" : heavy ? "hoodie" : "t-shirt", title: umbrella ? "Umbrella" : heavy ? "Wear heavy" : "Wear light",
    also: umbrella ? (heavy ? "Dress heavy too" : "Dress light") : "No umbrella needed", temp: Math.round(temp) + unit, feels: Math.round(fresh ? w.feels : now.feels) + unit, old: ctx.now - w.at > 3600000 };
};

// The city of Edit Widget. With none: New York, which the widget calls an example.
const findCity = async typed => {
  const name = String(typed ?? "").trim(), words = name.split(/\s+/);
  if (!name) return { latitude: 40.71, longitude: -74.01, label: "Example: New York" };
  const look = async q => {
    const r = await fetch("https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=" + encodeURIComponent(q));
    if (!r.ok) throw new Error("HTTP " + r.status + " for the city: " + (await r.text()).slice(0, 200));
    return (await r.json()).results?.[0];
  };
  const comma = n => words.slice(0, -n).join(" ") + ", " + words.slice(-n).join(" ");
  const hit = await look(name) ?? (name.includes(",") ? null : (await Promise.all([1, 2].filter(n => words.length > n).map(n => look(comma(n))))).find(Boolean));
  return hit ? { latitude: hit.latitude, longitude: hit.longitude, label: [hit.name, ["US", "CA", "AU"].includes(hit.country_code) ? hit.admin1 : hit.country].filter(Boolean).join(", ") } : null;
};

widget = {
  layout: 2,
  settings: {
    text: { title: "Apps", type: "text", default: "Instagram, Discord, Notion Cal, YouTube, TikTok, Pinterest, Maps, Gmail, Notion, Netflix, Claude, X" },
    location: { title: "Location", type: "text", default: "", reload: true },
  },
  perSettings: ["w", "place", "missing"],
  initialState: { w: null, place: "", missing: false },
  refreshMinutes: 30,
  async load(ctx) {
    const here = await findCity(settingsOf(ctx).location);
    ctx.state.missing = !here;
    if (!here) { ctx.state.w = null; ctx.state.place = ""; return; }
    const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + here.latitude.toFixed(2) + "&longitude=" + here.longitude.toFixed(2)
      + "&current=temperature_2m,apparent_temperature,weather_code&hourly=temperature_2m,apparent_temperature,precipitation_probability,weather_code"
      + "&forecast_days=3&timezone=auto&timeformat=unixtime&temperature_unit=" + ctx.units.temperature);
    if (!r.ok) throw new Error("HTTP " + r.status + " for the forecast: " + (await r.text()).slice(0, 200));
    const d = await r.json(), h = d.hourly;
    ctx.state.w = { at: ctx.now, unit: ctx.units.temperature, zone: d.timezone, temp: d.current.temperature_2m, feels: d.current.apparent_temperature,
      hours: h.time.map((t, i) => ({ at: t * 1000, temp: h.temperature_2m[i], feels: h.apparent_temperature[i], rain: h.precipitation_probability?.[i] ?? null, code: h.weather_code[i] })) };
    ctx.state.place = here.label;
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  leftOut: { small: ["refresh"] },
  timeline(ctx) { const next = Math.ceil((ctx.now + 1000) / 3600000) * 3600000; return Array.from({ length: 6 }, (_, i) => ({ at: next + i * 3600000, state: {} })); },
  render(ctx) {
    const { text } = settingsOf(ctx), f = ctx.family, W = ctx.width, H = ctx.height;
    const A = adviceOf(ctx), apps = appsOf(text), gray = { color: ink, opacity: 0.8 };
    const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
    const second = (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o });
    const root = { containerBackground: { linear: [ground, ground] }, tint: ink, color: ink, design: "rounded", fullBleed: true, padding: 0, spacing: 0, ...FULL };
    const waiting = ctx.state.missing ? "City not found" : ctx.loadError ? "No weather yet" : "Getting weather", title = A ? A.title : waiting;
    const wear = font => Icon(A ? A.icon : "cloud", { font, style: "duotone", color: ink, fill: accent, label: title, accentable: true });
    const again = Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: gray, width: 32, height: 32, frameAlign: "topTrailing" }));
    const facts = A ? A.temp + (A.rain ? ", rain " + A.rain + "%" : ", no rain") : " ";
    const place = (font, o = {}) => A?.old ? Text({ date: ctx.state.w.at, style: "relative" }, { font, color: gray, lineLimit: 1, ...o }) : second(ctx.state.place || " ", font, { minScale: 0.7, ...o });
    // The one thing for Spotify: DJ X
    const dj = (label, font, height) => Link(DJ, HStack({ spacing: 8, height, maxWidth: "infinity", background: strong, clip: "capsule" }, Icon("play", { font: 17, style: "fill", color: ink }), t(label, font, "semibold")));
    // A key: the icon (or the first letter) on a plate as wide as its column
    const key = (app, w, h, named) => { const plate = { width: w, height: h, background: plateFill, cornerRadius: 12 };
      return Link(app[1], VStack({ spacing: 4, width: w }, app[2] ? Icon(app[2], { font: named ? 28 : 17, color: ink, label: app[0], ...plate }) : t(app[0][0].toUpperCase(), named ? 20 : 17, "semibold", plate), named ? t(app[0], 13, "regular", { width: w, minScale: 0.7 }) : null)); };
    const dock = (rows, size, named, w, h) => { const shown = apps.slice(0, rows * 4), n = Math.ceil(shown.length / 4);
      return VStack({ spacing: 0, width: w, height: h }, Array.from({ length: n }, (_, r) => HStack({ spacing: 8, height: h / n, width: w, frameAlign: "leading" }, shown.slice(r * 4, r * 4 + 4).map(a => key(a, (w - 24) / 4, size, named))))); };

    if (f === "small") return VStack({ ...root, align: "leading", padding: { top: 16, bottom: 20, leading: 20, trailing: 16 } },
      HStack({ spacing: 0, height: 48, ...LEFT }, wear(40), Spacer({ minLength: 0 }), Link(DJ, Icon("play", { font: 17, style: "fill", color: ink, label: "Continue playing DJ X", width: 40, height: 40, background: strong, clip: "circle" }))),
      Spacer({ minLength: 0 }), t(title, 17, "bold", { minScale: 0.8 }), second(facts, 15, { margin: { top: 4 }, minScale: 0.8 }), place(13, { margin: { top: 4 } }));

    if (f === "medium") return HStack({ ...root },
      VStack({ spacing: 0, padding: { vertical: 16, leading: 16, trailing: 12 }, ...FULL }, dj("Continue DJ X", 13, 36), Spacer({ minLength: 0 }), dock(2, 36, false, W - 156 - 28, 88)),
      ZStack({ align: "topTrailing", width: 156, height: H, background: block }, VStack({ align: "leading", spacing: 0, padding: { top: 20, bottom: 20, leading: 16, trailing: 16 }, ...FULL, frameAlign: "topLeading" },
        wear(28), Spacer({ minLength: 0 }), t(title, 20, "bold", { minScale: 0.8 }), second(facts, 15, { margin: { top: 6 }, minScale: 0.8 }), second(A ? A.also : " ", 13, { margin: { top: 6 }, minScale: 0.8 }), place(13, { margin: { top: 4 } })),
        ZStack({ padding: { top: 16, trailing: 16 } }, again)));

    // Large and up: the block holds the advice, the dock DJ X and the apps
    const words = (w) => HStack({ spacing: 16, width: w, height: 102 }, wear(60), VStack({ align: "leading", spacing: 0, ...LEFT },
      HStack({ spacing: 0, height: 18, padding: { trailing: 32 }, ...LEFT }, place(15)), t(title, 28, "bold", { minScale: 0.7, margin: { top: 2 } }), second(A ? A.also : " ", 15, { margin: { top: 6 } }),
      second(A ? facts + ", feels " + A.feels : " ", 13, { margin: { top: 6 }, minScale: 0.8 })));
    const is12 = ctx.units.hours === 12, hour = ms => new Intl.DateTimeFormat(is12 ? "en-US" : "en-GB", { hour: is12 ? "numeric" : "2-digit", ...(is12 ? { hour12: true } : { minute: "2-digit", hourCycle: "h23" }), timeZone: ctx.state.w.zone ?? ctx.timeZone }).format(new Date(ms)).replace(" ", "");
    const hours = w => HStack({ spacing: 0, width: w }, (A ? A.next.slice(1, 7) : []).map(h => VStack({ spacing: 6, width: w / 6 },
      second(hour(h.at), 13), t(Math.round(h.temp) + "°", 15, "semibold"), second((h.rain ?? 0) + "%", 13))));
    const top = (w, h, strip) => ZStack({ align: "topTrailing", width: w, height: h, background: block },
      VStack({ align: "leading", spacing: 0, padding: { top: 20, bottom: 16, horizontal: 20 }, ...FULL, frameAlign: "topLeading" }, words(w - 40), strip ? [Spacer({ minLength: 0 }), t(A ? "Temperature and chance of rain" : " ", 13, "semibold", { margin: { bottom: 6 } }), hours(w - 40)] : null), ZStack({ padding: { top: 16, trailing: 16 } }, again));
    const lower = (w, h, rows, size) => VStack({ spacing: 0, width: w, height: h, padding: { top: 16, bottom: 20, horizontal: 16 } }, dj("Continue playing DJ X", 15, 44), Spacer({ minLength: 0 }), dock(rows, size, true, w - 32, h - 36 - 44 - 10));

    if (f === "large") return VStack(root, top(W, 138, false), lower(W, H - 138, 2, 40));
    if (f === "extraLarge") return VStack(root, top(W, 232, true), lower(W, H - 232, 3, 48));
    return HStack(root, lower(W / 2, H, 3, 48), top(W / 2, H, true));   // extraWide: DJ X and the apps at the left, the weather at the right
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const A = adviceOf(ctx); return VStack({ spacing: 0 }, Icon(A ? A.icon : "cloud", { font: 20, style: "fill", label: A ? A.title : "Weather" }), Text(A ? A.temp : "–", { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6 })); },
    rectangular: ctx => { const A = adviceOf(ctx); return VStack({ align: "leading", spacing: 0, ...LEFT }, Text(A ? A.title : "Weather", { font: 15, weight: "semibold", lineLimit: 1 }),
      Text(A ? A.temp + ", rain " + A.rain + "%" : "Loading", { font: 15, lineLimit: 1 }), Text(A ? (A.umbrella ? A.also : "No umbrella") : "Not loaded", { font: 15, color: "secondary", lineLimit: 1 })); },
    inline: ctx => { const A = adviceOf(ctx); return Text(A ? A.title + ", " + A.temp : "Weather not loaded"); },
  },
};
