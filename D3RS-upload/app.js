/* Layar D3RS. Membaca repository dan berkas teks. Tidak mengirim data ke luar. */
(function () {
  const repo = window.D3RS.repository;
  const PACKS = window.D3RS_STRINGS;
  function loadLang() {
    try {
      const saved = localStorage.getItem("d3rs.lang");
      if (saved === "en" || saved === "id") return saved;
    } catch (err) { /* keep the default */ }
    return "id";
  }
  let lang = loadLang();
  let S = PACKS[lang] || PACKS.id;
  let openHelpId = null;
  const app = document.getElementById("app");
  const header = document.getElementById("header");
  const main = document.getElementById("main");
  const halt = document.getElementById("halt");
  const sheet = document.getElementById("sheet");
  const STORE = "d3rs.visualToggles";
  const MONTHS_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const PILL = {
    "STRONG CANDIDATE": "strong",
    WATCHLIST: "watch",
    "HIGH RISK": "risk",
    REJECT: "reject",
    "INSUFFICIENT DATA": "insuf",
    OK: "ok",
    DEGRADED: "degraded",
    DOWN: "down",
    "NOT CONNECTED": "offline",
    DONE: "done",
    PENDING: "pending",
    BLOCKED: "blocked",
    "NOT TESTED": "untested",
    BUY: "buy",
    SELL: "sell",
    "NO TRADE": "insuf",
    VETO: "veto",
    SIMULATED: "sim",
    OPEN: "watch",
    CLOSED: "reject",
  };
  const TONE = {
    "STRONG CANDIDATE": "tone-strong",
    WATCHLIST: "tone-watch",
    "HIGH RISK": "tone-risk",
    REJECT: "tone-reject",
    "INSUFFICIENT DATA": "tone-insuf",
    BUY: "tone-good",
    SELL: "tone-bad",
    "NO TRADE": "tone-flat",
  };
  const CLASS_HELP = {
    "STRONG CANDIDATE": "strong",
    WATCHLIST: "watch",
    "HIGH RISK": "risk",
    REJECT: "reject",
    "INSUFFICIENT DATA": "insuf",
  };
  const FACTOR_HELP = {
    "Smart Money": "smart",
    Liquidity: "liquidity",
    "Volume & Momentum": "volume",
    "Holder Distribution": "holders",
    "Contract Security": "contract",
  };
  const AGENT_HELP = ["scout", "analyst", "smartagent", "riskguard", "debate", "performance"];
  const AGENT_ROLE = ["scout", "analyst", "smart", "risk", "debate", "report"];
  const SOL_FILTERS = [
    ["all", "Semua"],
    ["strong", "Menarik"],
    ["watch", "Pantau"],
    ["risk", "Risiko"],
    ["reject", "Tidak"],
    ["insufficient", "Kurang"],
  ];
  const XAU_FILTERS = [
    ["all", "Semua"],
    ["buy", "Beli"],
    ["sell", "Jual"],
    ["flat", "Diam"],
    ["open", "Terbuka"],
    ["closed", "Tutup"],
  ];

  const state = {
    tab: "home",
    solanaId: null,
    journalId: null,
    journalEngine: "solana",
    journalFilter: "all",
    timeframe: "M15",
    stage3Note: false,
    solanaSection: "ringkas",
    solanaRange: "hari",
    toggles: loadToggles(),
  };
  let lastScreen = "";

  function loadToggles() {
    const base = { solanaEngine: true, xauEngine: true, paperEntries: false, emergencyHalt: false };
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || "null");
      if (saved && typeof saved === "object") return Object.assign(base, saved);
    } catch (err) { /* biarkan di memori */ }
    return base;
  }
  function saveToggles() {
    try { localStorage.setItem(STORE, JSON.stringify(state.toggles)); } catch (err) { /* mode pribadi */ }
  }
  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function L(key) {
    return S.labels[key] != null ? S.labels[key] : String(key);
  }
  function pill(code) {
    return '<span class="pill ' + (PILL[code] || "pending") + '">' + esc(L(code)) + "</span>";
  }
  function helpBtn(id) {
    const item = S.glossary[id];
    const name = item ? item.title : id;
    return '<button type="button" class="help" data-action="help" data-help="' + id + '" aria-label="Bantuan: ' + esc(name) + '">?</button>';
  }
  function section(title, helpId, mark) {
    return '<h2 class="section"><i class="mark ' + (mark || "") + '"></i><span>' + esc(title) + "</span>" + (helpId ? helpBtn(helpId) : "") + "</h2>";
  }
  function formatNum(value) {
    const locale = lang === "en" ? "en-US" : "id-ID";
    return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value));
  }
  function formatMoneyString(value) {
    const raw = String(value == null ? "" : value).trim();
    if (!raw || raw === "—" || raw === "-") return "—";
    const n = Number(raw.replace(/,/g, ""));
    return Number.isFinite(n) ? formatNum(n) : L(raw);
  }
  function formatWhen(value) {
    const match = String(value).match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (!match) return String(value);
    const month = (lang === "en" ? MONTHS_EN : MONTHS_ID)[Number(match[2]) - 1];
    if (lang === "en") return month + " " + Number(match[3]) + ", " + match[1] + ", " + match[4] + ":" + match[5] + " UTC";
    return Number(match[3]) + " " + month + " " + match[1] + ", " + match[4] + "." + match[5] + " UTC";
  }
  function formatConf(raw) {
    const parts = String(raw).split("·");
    const num = lang === "en" ? parts[0].trim() : parts[0].trim().replace(".", ",");
    const word = (parts[1] || "").trim();
    return num + (word ? " · " + L(word) : "");
  }
  function endnote() {
    return '<p class="endnote">' + esc(S.ui.endnote) + "</p>";
  }
  function big(value, extra) {
    return '<span class="num ' + (extra || "") + '" data-n="' + value + '">' + formatNum(value) + "</span>";
  }
  function signed(value) {
    const sign = value > 0 ? "+" : "";
    return '<span class="num ' + (value >= 0 ? "up" : "down") + '" data-n="' + value + '" data-sign="' + (value > 0 ? "1" : "0") + '">' + sign + formatNum(value) + "</span>";
  }

  function parseHash() {
    const parts = (location.hash || "#/").replace(/^#/, "").split("/").filter(Boolean);
    const head = parts[0] || "home";
    if (head === "solana") return { tab: "solana", solanaId: parts[1] || null, journalId: null };
    if (head === "xau") return { tab: "xau", solanaId: null, journalId: null };
    if (head === "journal") return { tab: "journal", solanaId: null, journalId: parts[1] || null };
    if (head === "settings") return { tab: "settings", solanaId: null, journalId: null };
    return { tab: "home", solanaId: null, journalId: null };
  }
  function go(hash) {
    if (location.hash !== hash) location.hash = hash;
    applyHash();
  }
  function screenKey() {
    return [state.tab, state.solanaId || "", state.journalId || "", state.journalEngine, state.journalFilter, state.timeframe, state.stage3Note ? "1" : "0", state.solanaSection, state.solanaRange].join("|");
  }

  function candleSvg(bars) {
    const width = 320;
    const height = 156;
    const pad = 12;
    let max = -Infinity;
    let min = Infinity;
    bars.forEach(function (bar) {
      if (bar[1] > max) max = bar[1];
      if (bar[2] < min) min = bar[2];
    });
    const span = max - min || 1;
    const top = max + span * 0.1;
    const bot = min - span * 0.1;
    const range = top - bot;
    const slot = (width - pad * 2) / bars.length;
    const bodyW = Math.max(2.4, slot * 0.56);
    const y = function (price) { return pad + ((top - price) / range) * (height - pad * 2); };
    let lastDot = "";
    const parts = bars.map(function (bar, index) {
      const up = bar[3] >= bar[0];
      const x = pad + index * slot + slot / 2;
      const color = up ? "#3ddc97" : "#ff5d7a";
      const yBody = y(Math.max(bar[0], bar[3]));
      const bodyH = Math.max(1.4, y(Math.min(bar[0], bar[3])) - yBody);
      if (index === bars.length - 1) {
        lastDot = '<circle cx="' + x.toFixed(1) + '" cy="' + y(bar[3]).toFixed(1) + '" r="4.5" fill="' + color + '" class="tip-glow"/>';
      }
      return '<line x1="' + x.toFixed(1) + '" y1="' + y(bar[1]).toFixed(1) + '" x2="' + x.toFixed(1) + '" y2="' + y(bar[2]).toFixed(1) + '" stroke="' + color + '" stroke-width="1.2"/>' +
        '<rect x="' + (x - bodyW / 2).toFixed(1) + '" y="' + yBody.toFixed(1) + '" width="' + bodyW.toFixed(1) + '" height="' + bodyH.toFixed(1) + '" rx="1" fill="' + (up ? color : "#1a1020") + '" stroke="' + color + '" stroke-width="1"/>';
    });
    return '<svg class="chart" viewBox="0 0 ' + width + " " + height + '" role="img" aria-label="Grafik harga tiruan">' + parts.join("") + lastDot + "</svg>";
  }

  function spark(values) {
    const w = 320;
    const h = 96;
    const pad = 10;
    const min = Math.min.apply(null, values);
    const max = Math.max.apply(null, values);
    const span = max - min || 1;
    const pts = values.map(function (v, i) {
      return [
        pad + (i * (w - pad * 2)) / (values.length - 1),
        pad + (1 - (v - min) / span) * (h - pad * 2),
      ];
    });
    const d = pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" ");
    const last = pts[pts.length - 1];
    const area = d + " L " + last[0].toFixed(1) + " " + (h - 6) + " L " + pts[0][0].toFixed(1) + " " + (h - 6) + " Z";
    return '<svg class="chart" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Jejak dana tiruan"><path d="' + area + '" fill="rgba(61,220,151,0.16)"/><path d="' + d + '" fill="none" stroke="#3ddc97" stroke-width="2.4"/><circle class="tip-glow" cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="4.5" fill="#3ddc97"/></svg>';
  }

  function grokSvg() {
    const nodes = [
      [S.ui.nodeScout, "#3ee0ff"],
      [S.ui.nodeMarket, "#4c8dff"],
      [S.ui.nodeWallet, "#b794ff"],
      [S.ui.nodeRisk, "#ff5d7a"],
      [S.ui.nodeCheck, "#ffb020"],
      [S.ui.nodeNote, "#3ddc97"],
    ];
    const cx = 160;
    const cy = 112;
    let body = "";
    nodes.forEach(function (node, i) {
      const ang = (-90 + i * 60) * Math.PI / 180;
      const x = cx + Math.cos(ang) * 112;
      const y = cy + Math.sin(ang) * 74;
      body += '<path d="M' + x.toFixed(1) + " " + y.toFixed(1) + " Q 160 112 160 112" + '" fill="none" stroke="' + node[1] + '" stroke-width="1.3" stroke-dasharray="3 4" opacity="0.9"/>';
      body += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="15" fill="#10182b" stroke="' + node[1] + '" stroke-width="2"/>';
      body += '<text x="' + x.toFixed(1) + '" y="' + (y + 30).toFixed(1) + '" text-anchor="middle" fill="#d5deee" font-size="10">' + node[0] + "</text>";
    });
    return '<svg class="grok" viewBox="0 0 320 220" role="img" aria-label="GROK CORE">' + body +
      '<circle cx="160" cy="112" r="34" fill="#1a1408" stroke="#e7c56a" stroke-width="2"/>' +
      '<text x="160" y="108" text-anchor="middle" fill="#e7c56a" font-size="11" font-weight="700">GROK</text>' +
      '<text x="160" y="122" text-anchor="middle" fill="#e7c56a" font-size="11" font-weight="700">CORE</text></svg>';
  }

  function headerHome() {
    return '<div class="home-head"><img class="brand" src="logo-mark.png" alt="D3RS"><p class="page-kicker">' +
      esc(S.ui.homeKicker) + '</p><p class="lede">' + esc(S.ui.homeLede) + "</p></div>";
  }
  function headerSimple(kicker, title) {
    return '<p class="page-kicker">' + esc(kicker) + "</p><h1>" + esc(title) + "</h1>";
  }
  function headerBack(kicker, title) {
    return '<div class="page-row"><button class="back" type="button" data-action="back">' + esc(S.ui.back) + "</button><div>" + headerSimple(kicker, title) + "</div></div>";
  }

  function renderHome() {
    const system = repo.system();
    const alerts = repo.alerts();
    header.innerHTML = headerHome();
    const engines = system.engines.map(function (engine) {
      const help = engine.id === "core" ? "core" : engine.id === "solana" ? "degraded" : "demo";
      const extra = engine.extra
        ? '<div class="extra"><span class="term">' + esc(L(engine.extra.label)) + helpBtn("stage3") + "</span>" + pill(engine.extra.status) + "</div>"
        : "";
      const foot = (engine.id === "solana" && !state.toggles.solanaEngine) || (engine.id === "xau" && !state.toggles.xauEngine)
        ? '<p class="hint">' + esc(S.ui.deskFoot) + "</p>" : "";
      return '<article class="card ' + esc(engine.accent) + '"><div class="health-top"><h2 class="term">' + esc(L(engine.name)) + helpBtn(help) + "</h2>" + pill(engine.status) +
        '</div><p class="fresh">' + esc(S.ui.freshnessWord) + " " + esc(engine.freshness) + " · " + esc(S.prose.engine[engine.id]) + "</p>" + extra + foot + "</article>";
    }).join("");
    const fresh = system.freshness.map(function (row) {
      return '<div class="feat"><span>' + esc(L(row.label)) + '<br><span class="hint">' + esc(formatWhen(row.at)) + "</span></span>" + pill(row.state) + "</div>";
    }).join("");
    const alertRows = alerts.map(function (alert) {
      const engClass = alert.engine === "SOLANA" ? "eng-sol" : alert.engine === "XAUUSD" ? "eng-xau" : "eng-core";
      const inner = '<span class="alert-engine ' + engClass + '">' + esc(alert.engine) + '</span><span class="alert-title">' + esc(S.prose.alert[alert.id]) + '</span><span class="alert-time">' + esc(alert.time) + "</span>";
      if (alert.kind === "none") return '<div class="alert-row">' + inner + "</div>";
      return '<button class="alert" type="button" data-action="alert" data-kind="' + esc(alert.kind) + '" data-ref="' + esc(alert.ref) + '">' + inner + "</button>";
    }).join("");
    const toggles = [
      ["Solana research engine", state.toggles.solanaEngine],
      ["XAUUSD research engine", state.toggles.xauEngine],
      ["New paper entries", state.toggles.paperEntries],
      ["Emergency halt", state.toggles.emergencyHalt],
    ].map(function (row) {
      return '<div class="feat"><span>' + esc(L(row[0])) + "</span><span>" + esc(row[1] ? S.labels.On : S.labels.Off) + "</span></div>";
    }).join("");
    main.innerHTML =
      section(S.ui.health, "health", "c") + '<div class="stack">' + engines + "</div>" +
      section(S.ui.freshness, "freshness", "") + '<article class="card">' + fresh + "</article>" +
      section(S.ui.alerts, "", "y") + '<article class="card">' + alertRows + "</article>" +
      section(S.ui.ledgers, "separate", "y") +
      '<p class="callout">' + esc(S.prose.balance.separation) + "</p>" +
      '<div class="stack mt10">' + balanceCard("sol", system.balances.paper, "paper", "12480") + balanceCard("xau", system.balances.demo, "demo", "50000") + "</div>" +
      section(S.ui.toggles, "halt", "r") +
      '<article class="card"><p class="hint">' + esc(S.ui.togglesHint) + "</p>" + toggles + "</article>" +
      endnote();
    document.title = "D3RS";
  }

  function balanceCard(accent, book, kind, amount) {
    return '<article class="card balance ' + accent + '" data-balance="' + kind + '" data-amount="' + amount + '"><p class="who term">' +
      esc(L(book.book)) + " · " + esc(book.engine) + helpBtn(kind) + '</p><p class="num">' + formatMoneyString(book.amount) +
      '<span class="unit">' + esc(book.unit) + "</span></p><p class=\"hint\">" + esc(S.prose.balance[kind]) + "</p></article>";
  }

  function candidateButton(token, compact) {
    const score = token.score == null ? "—" : String(token.score);
    const per = token.score == null ? S.ui.incomplete : S.ui.per100;
    if (compact) {
      return '<button type="button" data-action="open-solana" data-id="' + esc(token.id) + '"><strong>' + esc(token.symbol) +
        '</strong><div class="mono">' + esc(score) + '</div><div class="hint">' + esc(L(token.classification)) + "</div></button>";
    }
    return '<article class="card sol ' + (TONE[token.classification] || "") + '"><button class="open" type="button" data-action="open-solana" data-id="' + esc(token.id) + '">' +
      '<div class="token"><div><h2>' + esc(token.symbol) + '</h2><p class="name">' + esc(token.name) + "</p></div>" +
      '<div class="score-wrap"><div class="num">' + esc(score) + '</div><div class="per">' + esc(per) + "</div></div></div></button>" +
      '<div class="pills">' + pill(token.classification) + helpBtn(CLASS_HELP[token.classification]) + (token.veto ? pill("VETO") + helpBtn("veto") : "") + "</div></article>";
  }

  function renderSolana() {
    header.innerHTML = headerSimple(S.ui.solKicker, S.ui.solDesk);
    const seg = ["ringkas", "pantau", "agen", "buku"].map(function (id) {
      return '<button type="button" data-action="section" data-section="' + id + '" aria-pressed="' + (state.solanaSection === id ? "true" : "false") + '">' + esc(S.ui[id]) + "</button>";
    }).join("");
    let body = "";
    if (state.solanaSection === "pantau") body = renderWatch();
    else if (state.solanaSection === "agen") body = renderAgents();
    else if (state.solanaSection === "buku") body = renderLedger();
    else body = renderDesk();
    main.innerHTML = '<div class="seg sol" role="tablist" aria-label="Bagian Solana">' + seg + "</div>" + body + endnote();
    document.title = "D3RS · Solana";
  }

  function renderDesk() {
    const desk = repo.solanaDesk();
    const list = repo.solanaCandidates();
    const ranges = ["hari", "minggu", "bulan"].map(function (id) {
      return '<button type="button" data-action="range" data-range="' + id + '" aria-pressed="' + (state.solanaRange === id ? "true" : "false") + '">' + esc(S.ui[id]) + "</button>";
    }).join("");
    const sleeves = desk.sleeves.map(function (row) {
      const pct = Math.round((row.amount / row.cap) * 100);
      return '<div class="factor"><div class="factor-top"><span>' + esc(L(row.id)) + "</span><span class=\"mono\">" + formatNum(row.amount) + "</span></div>" +
        '<p class="hint">' + esc(S.prose.sleeve[row.id]) + " · " + esc(S.ui.cap) + " " + formatNum(row.cap) + "</p>" +
        '<div class="track"><div class="fill good" data-fill="' + pct + '"></div></div></div>';
    }).join("");
    const strip = '<div class="strip">' + list.map(function (token) { return candidateButton(token, true); }).join("") + "</div>";
    return '<article class="card sol mt12" data-balance="paper" data-amount="12480"><p class="who term">' + esc(S.ui.solDesk) + helpBtn("paper") + "</p>" +
      big(desk.equity) + '<span class="unit">USDC</span><p class="hint mt8 term">' + esc(S.ui.solPnl) + " " + helpBtn("pnl") + "</p>" + signed(desk.pnl) +
      '<div class="pair mt10"><article class="stat"><p class="who term">' + esc(S.ui.solAlloc) + helpBtn("allocated") + "</p>" + big(desk.allocated, "compact") +
      '</article><article class="stat"><p class="who term">' + esc(S.ui.solFree) + helpBtn("available") + "</p>" + big(desk.available, "compact") + "</article></div></article>" +
      section(S.ui.solChart, "pnl", "g") +
      '<div class="seg sol">' + ranges + "</div>" +
      '<article class="card mt10">' + spark(desk.ranges[state.solanaRange]) + '<p class="hint">SOL · ' + esc(S.ui[state.solanaRange]) + "</p></article>" +
      section("GROK CORE", "grok", "y") +
      '<article class="card">' + grokSvg() + '<p class="hint">' + esc(S.ui.notRunning) + "</p>" + helpBtn("agents") + "</article>" +
      section(S.ui.solManager, "manager", "y") +
      '<article class="card"><p class="hint">' + esc(S.ui.solManagerOk) + "</p>" + sleeves + "</article>" +
      section(S.ui.solWatch, "strong", "c") + strip +
      '<button class="linkish" type="button" data-action="section" data-section="pantau">' + esc(S.ui.seeAll) + "</button>";
  }

  function renderWatch() {
    return '<div class="stack mt12">' + repo.solanaCandidates().map(function (token) { return candidateButton(token, false); }).join("") + "</div>";
  }

  function renderAgents() {
    const system = repo.system().engines.find(function (engine) { return engine.id === "solana"; });
    const cards = AGENT_HELP.map(function (helpId, index) {
      const name = ["Scout", "Market Analyst", "Smart Money Intelligence", "Risk Guard", "Debate & Validation", "Performance & Reporting"][index];
      const lines = repo.solanaCandidates().map(function (token) {
        const detail = repo.solanaDetail(token.id);
        const agent = detail.agents[index];
        return '<p class="log">' + esc(token.symbol) + " · " + esc(L(agent.verdict)) + " · " + esc(S.prose.agent[token.id][index]) + "</p>";
      }).join("");
      return '<article class="card agent" data-role="' + AGENT_ROLE[index] + '"><div class="agent-top"><h3 class="term">' + esc(L(name)) + helpBtn(helpId) + "</h3>" + pill("SIMULATED") +
        '</div><p class="hint">' + esc(S.prose.roleHint) + "</p>" + lines + "</article>";
    }).join("");
    const logs = repo.solanaDesk().logs.map(function (row) {
      return '<p class="log">' + esc(row.time) + " · " + esc(row.engine) + " · " + esc(S.prose.log[row.id]) + "</p>";
    }).join("");
    return section(S.ui.solHealth, "degraded", "c") +
      '<article class="card sol"><div class="health-top"><h2>' + esc(S.ui.solEngine) + "</h2>" + pill(system.status) + "</div><p class=\"fresh\">" + esc(S.prose.engine.solana) + "</p></article>" +
      section(S.ui.solAgents, "agents", "p") + '<div class="stack">' + cards + "</div>" +
      section(S.ui.solLogs, "agents", "") + '<article class="card">' + logs + "</article>";
  }

  function renderLedger() {
    const list = repo.solanaCandidates();
    const desk = repo.solanaDesk();
    const vetoes = list.filter(function (token) { return token.veto; }).length;
    const unknown = list.filter(function (token) { return token.score == null; }).length;
    const strong = list.filter(function (token) { return token.classification === "STRONG CANDIDATE"; }).length;
    const rows = desk.ledger.map(function (row) {
      const cls = row.kind === "plus" ? "up" : row.kind === "block" ? "down" : "";
      const amount = row.amount ? formatNum(row.amount) + " USDC" : "—";
      return '<article class="card ' + (row.kind === "block" ? "tone-risk" : "tone-good") + '"><p class="list-time">' + esc(formatWhen(row.time)) + "</p><h2 class=\"list-title\">" +
        esc(S.prose.ledger[row.id]) + '</h2><p class="num compact ' + cls + '">' + esc(amount) + '</p><p class="hint">' + esc(S.ui.noOrder) + "</p></article>";
    }).join("");
    return '<div class="grid2 mt12"><article class="card stat"><p class="who">' + esc(S.ui.countCoins) + '</p><p class="num">' + list.length +
      '</p></article><article class="card stat"><p class="who">' + esc(S.ui.countStrong) + '</p><p class="num up">' + strong +
      '</p></article><article class="card stat"><p class="who">' + esc(S.ui.countVeto) + '</p><p class="num down">' + vetoes +
      '</p></article><article class="card stat"><p class="who">' + esc(S.ui.countUnknown) + '</p><p class="num">' + unknown + "</p></article></div>" +
      section(S.ui.solLedger, "paper", "g") + '<div class="stack">' + rows + "</div>";
  }

  function renderSolanaDetail() {
    const detail = repo.solanaDetail(state.solanaId);
    if (!detail) {
      header.innerHTML = headerBack(S.ui.solKicker, S.ui.missing);
      main.innerHTML = '<p class="empty">' + esc(S.ui.missingToken) + "</p>";
      return;
    }
    header.innerHTML = headerBack(S.ui.solKicker, detail.symbol);
    const score = detail.score == null ? "—" : String(detail.score);
    const per = detail.score == null ? S.ui.incomplete : S.ui.per100;
    const scoreNote = detail.score == null
      ? S.ui.knownLine.replace("{n}", String(detail.knownSubtotal))
      : S.ui.fullLine.replace("{n}", String(detail.score));
    const factors = detail.factors.map(function (factor) {
      const label = '<span class="term">' + esc(L(factor.label)) + helpBtn(FACTOR_HELP[factor.label]) + "</span>";
      if (factor.value == null) {
        return '<div class="factor"><div class="factor-top">' + label + "<span>" + esc(S.ui.weight) + " " + factor.weight + '</span></div><div class="unknown-flag">' + esc(L("Unknown")) + "</div></div>";
      }
      const pct = Math.round((factor.value / factor.weight) * 100);
      return '<div class="factor"><div class="factor-top">' + label + '<span class="mono">' + factor.value + "/" + factor.weight + '</span></div><div class="track"><div class="fill" data-fill="' + pct + '"></div></div></div>';
    }).join("");
    const agents = detail.agents.map(function (agent, index) {
      return '<article class="card agent" data-role="' + AGENT_ROLE[index] + '"><div class="agent-top"><h3 class="term">' + esc(L(agent.name)) + helpBtn(AGENT_HELP[index]) + "</h3>" + pill(agent.mode) +
        '</div><p class="verdict" data-v="' + esc(agent.verdict) + '">' + esc(L(agent.verdict)) + '</p><p class="note">' + esc(S.prose.agent[detail.id][index]) + "</p></article>";
    }).join("");
    const evidence = detail.evidence.map(function (row) {
      return '<article class="card evidence"><h3>' + esc(L(row.source)) + "</h3><p>" + esc(S.ui.observed) + " " + esc(formatWhen(row.observedAt)) + "</p><p>" + esc(S.ui.confidence) + " " + esc(formatConf(row.confidence)) + "</p></article>";
    }).join("");
    main.innerHTML =
      '<article class="card sol ' + (TONE[detail.classification] || "") + '" data-veto="' + (detail.veto ? "yes" : "no") + '"><div class="hero-score"><div><p class="who">' + esc(detail.name) + '</p><p class="num">' + esc(score) + "</p></div>" +
      '<div class="score-wrap"><div class="per term">' + esc(per) + helpBtn("score") + '</div><div class="pills">' + pill(detail.classification) + helpBtn(CLASS_HELP[detail.classification]) + (detail.veto ? pill("VETO") : "") + "</div></div></div>" +
      '<p class="hint mt8">' + esc(scoreNote) + "</p></article>" +
      '<article class="card mt10"><div class="split"><span class="term">' + esc(L("VETO")) + helpBtn("veto") + "</span><strong>" + esc(detail.veto ? S.ui.vetoYes : S.ui.vetoNo) + "</strong></div>" +
      '<p class="hint">' + esc(detail.veto ? S.ui.vetoOn : S.ui.vetoOff) + "</p></article>" +
      section(S.ui.breakdown, "score", "c") + '<article class="card">' + factors + "</article>" +
      section(S.ui.agentTitle, "agents", "p") + '<p class="hint">' + esc(S.ui.agentHint) + '</p><div class="stack mt8">' + agents + "</div>" +
      section(S.ui.evidence, "freshness", "") + '<div class="stack">' + evidence + "</div>" + endnote();
    document.title = "D3RS · " + detail.symbol;
  }

  function renderXau() {
    const tf = state.timeframe;
    const book = repo.xau(tf);
    const copy = S.prose.xau[tf];
    header.innerHTML = headerSimple(S.ui.xauKicker, S.ui.xauTitle);
    const times = repo.xauTimeframes().map(function (item) {
      return '<button type="button" data-action="tf" data-tf="' + item + '" aria-pressed="' + (item === tf ? "true" : "false") + '">' + item + "</button>";
    }).join("");
    const summaries = [
      [S.ui.trend, L(book.trend)],
      [S.ui.volatility, L(book.volatility)],
      [S.ui.structure, L(book.structure)],
      [S.ui.support, formatMoneyString(book.support)],
      [S.ui.resistance, formatMoneyString(book.resistance)],
    ].map(function (row) {
      return '<article class="card mini xau"><p class="k">' + esc(row[0]) + '</p><p class="v">' + esc(row[1]) + "</p></article>";
    }).join("");
    const side = book.signal === "BUY" ? "buy" : book.signal === "SELL" ? "sell" : "flat";
    const levels = [
      [S.ui.entry, book.entry, "signal"],
      [L("Invalidation") || S.labels["Entry"], book.invalidation, "invalidation"],
      [L("Simulated SL"), book.sl, "sl"],
      [L("Simulated TP"), book.tp, "tp"],
      [L("R-multiple"), L(book.rMultiple), "rmult"],
    ];
    const levelHtml = [
      ["entry", book.entry],
      ["invalidation", book.invalidation],
      ["sl", book.sl],
      ["tp", book.tp],
      ["rmult", L(book.rMultiple)],
    ].map(function (row) {
      const titles = { entry: S.ui.entry, invalidation: S.glossary.invalidation.title, sl: S.glossary.sl.title, tp: S.glossary.tp.title, rmult: S.glossary.rmult.title };
      const shown = row[0] === "rmult" ? row[1] : formatMoneyString(row[1]);
      return "<div><span class=\"term\">" + esc(titles[row[0]]) + helpBtn(row[0] === "entry" ? "signal" : row[0]) + '</span><strong class="mono">' + esc(shown) + "</strong></div>";
    }).join("");
    const lows = Math.min.apply(null, book.candles.map(function (bar) { return bar[2]; }));
    const highs = Math.max.apply(null, book.candles.map(function (bar) { return bar[1]; }));
    const note = state.stage3Note ? '<p class="callout stage-note">' + esc(S.ui.stageNote) + "</p>" : "";
    main.innerHTML =
      '<div class="stack"><article class="stage"><span class="pill ok">' + esc(S.ui.stage1tag) + '</span><div><strong class="term">' + esc(S.ui.stage1) + helpBtn("stage1") + "</strong><p>" + esc(S.ui.stage1p) + "</p></div></article>" +
      '<article class="stage current"><span class="pill done">' + esc(S.ui.stage2tag) + '</span><div><strong class="term">' + esc(S.ui.stage2) + helpBtn("stage2") + "</strong><p>" + esc(S.ui.stage2p) + "</p></div></article>" +
      '<article class="stage locked"><span class="pill offline">' + esc(S.ui.locked) + '</span><div><strong class="term">' + esc(S.ui.stage3) + helpBtn("stage3") + "</strong><p>" + esc(S.ui.stage3p) +
      '</p><button type="button" class="chip" data-action="stage3" aria-expanded="' + (state.stage3Note ? "true" : "false") + '">' + esc(S.ui.why) + "</button></div></article>" +
      note + "</div>" +
      '<div class="seg xau mt12" role="group" aria-label="Jangka waktu">' + times + "</div>" +
      '<article class="card xau" data-last="' + book.last + '"><div class="chart-top"><div><p class="who">' + esc(S.ui.simulatedPx) + " " + esc(tf) + '</p><p class="num">' + formatNum(book.last) + "</p></div>" + pill(book.signal) + "</div>" +
      candleSvg(book.candles) + '<div class="chart-meta"><span>' + esc(S.ui.low) + " " + formatNum(lows) + "</span><span>" + esc(S.ui.high) + " " + formatNum(highs) + "</span></div></article>" +
      section(S.ui.read, "signal", "y") + '<div class="grid2">' + summaries + "</div>" +
      section(S.ui.signal, "signal", "g") +
      '<article class="card signal ' + side + '"><p class="who">' + esc(S.ui.signal) + " · " + esc(tf) + '</p><p class="side">' + esc(L(book.signal)) + '</p><p class="reason">' + esc(copy.rationale) + '</p><div class="levels">' + levelHtml + '</div><p class="hint mt10">' + esc(copy.level) + "</p></article>" +
      section(S.ui.riskTitle, "riskcheck", "p") +
      '<article class="card risk-card"><p class="who">' + esc(S.ui.riskWho) + '</p><p class="risk-result">' + esc(L(book.risk.result)) + '</p><p class="reason">' + esc(copy.risk) + "</p></article>" +
      endnote();
    document.title = "D3RS · XAUUSD";
  }

  function journalTone(entry) {
    if (entry.id === "jx-h4" || entry.badge === "STRONG CANDIDATE") return "tone-good";
    if (entry.id === "jx-m15" || entry.badge === "HIGH RISK" || entry.badge === "REJECT") return "tone-bad";
    if (entry.badge === "INSUFFICIENT DATA" || entry.badge === "NO TRADE") return "tone-insuf";
    if (entry.badge === "SELL") return "tone-bad";
    if (entry.badge === "BUY") return "tone-good";
    return "tone-watch";
  }

  function renderJournal() {
    const xau = state.journalEngine === "xauusd";
    header.innerHTML = headerSimple(xau ? S.ui.xauKicker : S.ui.solKicker, S.ui.journalTitle);
    if (state.journalId) {
      renderJournalDetail();
      return;
    }
    const filters = xau
      ? [["all", S.ui.filterAll], ["buy", S.ui.filterBuy], ["sell", S.ui.filterSell], ["flat", S.ui.filterFlat], ["open", S.ui.filterOpen], ["closed", S.ui.filterClosed]]
      : [["all", S.ui.filterAll], ["strong", S.ui.filterStrong], ["watch", S.ui.filterWatch], ["risk", S.ui.filterRisk], ["reject", S.ui.filterReject], ["insufficient", S.ui.filterThin]];
    const chips = filters.map(function (item) {
      return '<button class="chip" type="button" data-action="filter" data-filter="' + item[0] + '" aria-pressed="' + (item[0] === state.journalFilter ? "true" : "false") + '">' + esc(item[1]) + "</button>";
    }).join("");
    let rows = repo.journal(xau ? "xauusd" : "solana");
    if (state.journalFilter !== "all") rows = rows.filter(function (entry) { return entry.filters.indexOf(state.journalFilter) !== -1; });
    const cards = rows.length ? rows.map(function (entry) {
      const text = S.prose.journal[entry.id];
      return '<button class="card list-hit ' + (xau ? "xau " : "sol ") + journalTone(entry) + '" type="button" data-action="open-journal" data-id="' + esc(entry.id) + '">' +
        '<div class="pills">' + pill(entry.badge) + (entry.state ? pill(entry.state) : "") + "</div>" +
        '<h2 class="list-title">' + esc(text.title) + '</h2><p class="list-summary">' + esc(text.summary) + '</p><p class="list-time">' + esc(formatWhen(entry.time)) + "</p></button>";
    }).join("") : '<p class="empty">' + esc(S.ui.emptyFilter) + "</p>";
    const line = state.toggles.paperEntries ? S.ui.entriesOn : S.ui.entriesOff;
    main.innerHTML =
      '<div class="seg ' + (xau ? "xau" : "sol") + '" role="tablist">' +
      '<button type="button" data-action="engine" data-engine="solana" aria-pressed="' + (xau ? "false" : "true") + '">Solana</button>' +
      '<button type="button" data-action="engine" data-engine="xauusd" aria-pressed="' + (xau ? "true" : "false") + '">XAUUSD</button></div>' +
      section(S.ui.journalTitle, "journal", xau ? "y" : "c") +
      '<div class="chips ' + (xau ? "xau" : "") + '">' + chips + "</div>" +
      '<p class="hint">' + rows.length + " " + esc(S.ui.records) + " · " + esc(line) + '</p><div class="stack mt10">' + cards + "</div>" + endnote();
    document.title = "D3RS · Catatan";
  }

  function renderJournalDetail() {
    const entry = repo.journalEntry(state.journalId);
    const xau = state.journalEngine === "xauusd";
    if (!entry) {
      header.innerHTML = headerBack(xau ? S.ui.xauKicker : S.ui.solKicker, S.ui.missing);
      main.innerHTML = '<p class="empty">' + esc(S.ui.missingNote) + "</p>";
      return;
    }
    const text = S.prose.journal[entry.id];
    header.innerHTML = headerBack(entry.engine === "xauusd" ? S.ui.xauKicker : S.ui.solKicker, L(entry.badge));
    const facts = entry.facts.map(function (fact) {
      return "<div><dt>" + esc(L(fact[0])) + "</dt><dd>" + esc(formatMoneyString(fact[1])) + "</dd></div>";
    }).join("");
    main.innerHTML = '<article class="card ' + (entry.engine === "xauusd" ? "xau " : "sol ") + journalTone(entry) + '"><div class="pills">' + pill(entry.badge) + (entry.state ? pill(entry.state) : "") +
      '</div><h2 class="list-title mt10">' + esc(text.title) + '</h2><p class="list-time">' + esc(formatWhen(entry.time)) + '</p><p class="reason">' + esc(text.body) +
      '</p><dl class="facts">' + facts + "</dl></article>" + endnote();
    document.title = "D3RS · Catatan";
  }

  function renderSettings() {
    header.innerHTML = headerSimple(S.ui.settingsKicker, S.ui.settingsTitle);
    const about = repo.about();
    const features = repo.features().map(function (feature) {
      return '<div class="feat"><span>' + esc(L(feature.name)) + "</span>" + pill(feature.status) + "</div>";
    }).join("");
    const toggles = [
      ["solanaEngine", "Solana research engine", "Shows as on or off. Does not connect.", ""],
      ["xauEngine", "XAUUSD research engine", "Shows as on or off. Does not connect.", ""],
      ["paperEntries", "New paper entries", "Visual flag only. Nothing is recorded remotely.", ""],
      ["emergencyHalt", "Emergency halt", "Arms the silver bar. No engine is attached.", " halt-switch"],
    ].map(function (row) {
      const on = state.toggles[row[0]] ? "true" : "false";
      return '<div class="toggle-row"><div class="toggle-copy"><strong>' + esc(L(row[1])) + (row[0] === "emergencyHalt" ? helpBtn("halt") : "") +
        '</strong><p class="hint">' + esc(L(row[2])) + '</p></div><button class="switch' + row[3] + '" type="button" role="switch" aria-checked="' + on +
        '" data-action="toggle" data-key="' + row[0] + '" aria-label="' + esc(L(row[1])) + '"><span class="knob"></span></button></div>';
    }).join("");
    main.innerHTML =
      '<article class="card"><p class="who">' + esc(S.ui.language) + '</p><div class="seg mt8" role="group" aria-label="' + esc(S.ui.language) + '">' +
      '<button type="button" data-action="lang" data-lang="id">Bahasa Indonesia</button>' +
      '<button type="button" data-action="lang" data-lang="en">English</button></div><p class="hint mt8">' + esc(S.ui.languageHint) + "</p></article>" +
      '<article class="card mt10"><p class="who term">' + esc(S.ui.source) + helpBtn("source") + '</p><p class="num compact">' + esc(S.ui.simulated) + '</p><p class="hint">' + esc(S.ui.sourceHint) + "</p></article>" +
      section(S.ui.theme, "simulation", "p") +
      '<article class="card"><h2>' + esc(S.prose.themeName) + '</h2><p class="hint">' + esc(S.prose.themeBody) + '</p><div class="swatches" aria-hidden="true"><i class="sw b"></i><i class="sw c"></i><i class="sw bl"></i><i class="sw g"></i><i class="sw p"></i><i class="sw y"></i></div></article>' +
      section(S.ui.features, "source", "") + '<article class="card">' + features + "</article>" +
      section(S.ui.switches, "halt", "r") +
      '<article class="card"><p class="hint">' + esc(S.ui.switchHint) + "</p>" + toggles + "</article>" +
      section(S.ui.about, "", "y") +
      '<article class="card"><h2>D3RS</h2><div class="facts"><div><dt>' + esc(S.ui.version) + "</dt><dd>" + esc(about.version) + "</dd></div><div><dt>" + esc(S.ui.build) + "</dt><dd>" + esc(S.ui.webPreview) + "</dd></div><div><dt>" + esc(S.ui.source) + "</dt><dd>" + esc(S.ui.simulated) + "</dd></div><div><dt>" + esc(S.ui.books) + "</dt><dd>" + esc(S.ui.booksValue) + '</dd></div></div><p class="hint mt10">' + esc(S.ui.aboutHint) + "</p></article>" +
      endnote();
    document.title = "D3RS · Setelan";
  }

  function animateNumbers() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    main.querySelectorAll("[data-n]").forEach(function (el) {
      const target = Number(el.getAttribute("data-n"));
      const sign = el.getAttribute("data-sign") === "1";
      const start = performance.now();
      function tick(now) {
        const t = Math.min(1, (now - start) / 650);
        const eased = 1 - Math.pow(1 - t, 3);
        const current = target * eased;
        el.textContent = (sign ? "+" : "") + formatNum(current);
        if (t < 1) requestAnimationFrame(tick);
        else el.textContent = (sign ? "+" : "") + formatNum(target);
      }
      requestAnimationFrame(tick);
    });
  }

  function render() {
    const scroll = main.scrollTop;
    const key = screenKey();
    app.dataset.accent = state.tab === "solana" ? "sol" : state.tab === "xau" ? "xau" : state.tab === "journal" ? (state.journalEngine === "xauusd" ? "xau" : "sol") : "neutral";
    syncChrome();
    halt.hidden = !state.toggles.emergencyHalt;
    halt.textContent = state.toggles.emergencyHalt ? S.ui.haltBanner : "";
    if (state.tab === "home") renderHome();
    else if (state.tab === "solana") {
      if (state.solanaId) renderSolanaDetail();
      else renderSolana();
    } else if (state.tab === "xau") renderXau();
    else if (state.tab === "journal") renderJournal();
    else renderSettings();
    main.querySelectorAll("[data-fill]").forEach(function (el) { el.style.width = el.getAttribute("data-fill") + "%"; });
    document.querySelectorAll(".tab").forEach(function (tab) {
      if (tab.dataset.tab === state.tab) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    });
    if (key === lastScreen) main.scrollTop = scroll;
    else main.scrollTop = 0;
    lastScreen = key;
    syncChrome();
    animateNumbers();
  }

  function syncChrome() {
    document.documentElement.lang = lang;
    const tabs = {
      home: S.ui.tabHome,
      solana: S.ui.tabSol,
      xau: S.ui.tabXau,
      journal: S.ui.tabJournal,
      settings: S.ui.tabSettings,
    };
    document.querySelectorAll(".tab").forEach(function (tab) {
      const label = tab.querySelector(".tab-label");
      if (label && tabs[tab.dataset.tab]) label.textContent = tabs[tab.dataset.tab];
    });
    const mode = document.querySelector(".mode-label");
    if (mode) mode.textContent = S.ui.mode;
    document.querySelectorAll("[data-lang]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.dataset.lang === lang ? "true" : "false");
    });
    const close = document.querySelector(".sheet-close");
    if (close) close.textContent = S.ui.close;
  }
  function fillSheet() {
    const item = openHelpId ? S.glossary[openHelpId] : null;
    if (!item) return;
    document.getElementById("sheet-title").textContent = item.title;
    document.getElementById("sheet-body").textContent = item.body;
    const line = document.getElementById("sheet-en");
    line.textContent = item.alt ? (lang === "id" ? S.ui.originalTerm + item.alt : item.alt) : "";
  }
  function openHelp(id) {
    if (!S.glossary[id]) return;
    openHelpId = id;
    fillSheet();
    sheet.hidden = false;
    const close = sheet.querySelector(".sheet-close");
    if (close) close.focus();
  }
  function closeHelp() {
    openHelpId = null;
    sheet.hidden = true;
  }
  function applyLanguage(next) {
    const chosen = next === "en" ? "en" : "id";
    lang = chosen;
    S = PACKS[lang] || PACKS.id;
    try { localStorage.setItem("d3rs.lang", lang); } catch (err) { /* the screen still switches */ }
    render();
    if (openHelpId) fillSheet();
  }

  function applyHash() {
    const next = parseHash();
    state.tab = next.tab;
    state.solanaId = next.solanaId;
    state.journalId = next.journalId;
    if (state.journalId) {
      const entry = repo.journalEntry(state.journalId);
      if (entry) state.journalEngine = entry.engine;
    }
    render();
  }

  app.addEventListener("click", function (event) {
    const el = event.target.closest("[data-action]");
    if (!el || !app.contains(el)) return;
    const action = el.dataset.action;
    if (action === "help") {
      openHelp(el.dataset.help);
      return;
    }
    if (action === "close-help") {
      closeHelp();
      return;
    }
    if (action === "lang") {
      applyLanguage(el.dataset.lang);
      return;
    }
    if (action === "tab") {
      const hash = { home: "#/", solana: "#/solana", xau: "#/xau", journal: "#/journal", settings: "#/settings" }[el.dataset.tab];
      if (hash) go(hash);
    } else if (action === "open-solana") go("#/solana/" + el.dataset.id);
    else if (action === "open-journal") go("#/journal/" + el.dataset.id);
    else if (action === "back") {
      if (state.tab === "solana") go("#/solana");
      else if (state.tab === "journal") go("#/journal");
      else go("#/");
    } else if (action === "engine") {
      state.journalEngine = el.dataset.engine;
      state.journalFilter = "all";
      if (state.journalId) go("#/journal");
      else render();
    } else if (action === "filter") {
      state.journalFilter = el.dataset.filter;
      render();
    } else if (action === "tf") {
      state.timeframe = el.dataset.tf;
      render();
    } else if (action === "section") {
      state.solanaSection = el.dataset.section;
      if (state.solanaId) go("#/solana");
      else render();
    } else if (action === "range") {
      state.solanaRange = el.dataset.range;
      render();
    } else if (action === "toggle") {
      state.toggles[el.dataset.key] = !state.toggles[el.dataset.key];
      saveToggles();
      render();
    } else if (action === "stage3") {
      state.stage3Note = !state.stage3Note;
      render();
    } else if (action === "alert") {
      if (el.dataset.kind === "solana") go("#/solana/" + el.dataset.ref);
      else if (el.dataset.kind === "xau") {
        state.timeframe = el.dataset.ref || state.timeframe;
        go("#/xau");
      }
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeHelp();
  });
  document.addEventListener("gesturestart", function (event) { event.preventDefault(); });
  document.addEventListener("touchmove", function (event) {
    if (event.touches && event.touches.length > 1) event.preventDefault();
  }, { passive: false });

  window.addEventListener("hashchange", applyHash);
  if (!location.hash) history.replaceState(null, "", location.pathname + location.search + "#/");
  applyHash();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(function (err) { console.error(err); });
    });
  }
})();
