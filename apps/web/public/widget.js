(function () {
  var script = document.currentScript;
  if (!script || window.__siqLoaded) return;
  window.__siqLoaded = true;
  var KEY = script.getAttribute("data-key");
  var API = (script.getAttribute("data-api") || "").replace(/\/$/, "");
  if (!KEY || !API) return console.error("SupportIQ: data-key and data-api are required");
  var LS = "siq_token_" + KEY;
  var token = null;
  try {
    token = localStorage.getItem(LS);
  } catch (e) {}
  var seen = {};
  var lastAt = null;
  var sending = false;
  var timer = null;
  var open = false;
  var ended = false;
  var host = document.createElement("div");
  host.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:2147483647;";
  document.body.appendChild(host);
  var root = host.attachShadow({ mode: "open" });
  root.innerHTML =
    "<style>" +
    "*{box-sizing:border-box;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif}" +
    ".btn{width:58px;height:58px;border-radius:50%;border:0;cursor:pointer;color:#fff;font-size:26px;background:linear-gradient(135deg,#4f46e5,#06b6d4);box-shadow:0 8px 24px rgba(79,70,229,.45)}" +
    ".panel{display:none;flex-direction:column;position:absolute;bottom:72px;right:0;width:360px;max-width:calc(100vw - 32px);height:520px;max-height:calc(100vh - 110px);background:#fff;color:#0f172a;border-radius:16px;box-shadow:0 16px 48px rgba(15,23,42,.25);overflow:hidden;border:1px solid #e2e8f0}" +
    ".panel.open{display:flex}" +
    ".head{padding:14px 16px;color:#fff;background:linear-gradient(135deg,#4f46e5,#06b6d4)}" +
    ".head b{display:block;font-size:15px}.head span{font-size:12px;opacity:.9}" +
    ".msgs{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:8px;background:#f8fafc}" +
    ".m{max-width:80%;padding:9px 13px;border-radius:14px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-break:break-word}" +
    ".c{align-self:flex-end;background:#4f46e5;color:#fff;border-bottom-right-radius:4px}" +
    ".b{align-self:flex-start;background:#fff;border:1px solid #e2e8f0;border-bottom-left-radius:4px}" +
    ".s{align-self:center;font-size:12px;color:#64748b;background:none}" +
    ".who{font-size:11px;color:#64748b;margin:0 4px -4px}" +
    ".typing{align-self:flex-start;font-size:12px;color:#64748b}" +
    "form{display:flex;gap:8px;padding:10px;border-top:1px solid #e2e8f0;background:#fff}" +
    "input{flex:1;border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;font-size:14px;outline:none}" +
    "input:focus{border-color:#6366f1}" +
    "form button,.again{border:0;border-radius:10px;padding:0 14px;background:#4f46e5;color:#fff;font-size:14px;cursor:pointer}" +
    ".again{padding:9px 14px;align-self:center}" +
    "button:disabled{opacity:.6;cursor:not-allowed}" +
    "@media (prefers-color-scheme:dark){.panel{background:#111827;color:#e5e7eb;border-color:#1f2937}.msgs{background:#0b0f1a}.b{background:#1f2937;border-color:#374151;color:#e5e7eb}form{background:#111827;border-color:#1f2937}input{background:#0b0f1a;color:#e5e7eb;border-color:#374151}}" +
    "</style>" +
    '<div class="panel"><div class="head"><b></b><span>Ask us anything</span></div><div class="msgs"></div>' +
    '<form><input maxlength="1000" placeholder="Type your message" aria-label="Message" /><button type="submit">Send</button></form></div>' +
    '<button class="btn" aria-label="Open chat">&#128172;</button>';
  var panel = root.querySelector(".panel");
  var msgsEl = root.querySelector(".msgs");
  var form = root.querySelector("form");
  var input = root.querySelector("input");
  var sendBtn = form.querySelector("button");
  var bubble = root.querySelector(".btn");
  var title = root.querySelector(".head b");
  var typingEl = null;
  function api(path, opts) {
    opts = opts || {};
    var headers = { "Content-Type": "application/json" };
    if (token) headers["x-visitor-token"] = token;
    return fetch(API + "/widget" + path, { method: opts.method || "GET", headers: headers, body: opts.body }).then(
      function (r) {
        return r
          .json()
          .catch(function () {
            return {};
          })
          .then(function (d) {
            return { ok: r.ok, status: r.status, data: d };
          });
      },
    );
  }
  function scroll() {
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }
  function add(type, text, who) {
    if (who) {
      var w = document.createElement("div");
      w.className = "who";
      w.textContent = who;
      msgsEl.appendChild(w);
    }
    var d = document.createElement("div");
    d.className = "m " + type;
    d.textContent = text;
    msgsEl.appendChild(d);
    scroll();
    return d;
  }
  function render(m, skipCustomer) {
    if (seen[m.id]) return;
    seen[m.id] = true;
    if (!lastAt || m.createdAt > lastAt) lastAt = m.createdAt;
    if (m.senderType === "CUSTOMER") {
      if (!skipCustomer) add("c", m.body);
      return;
    }
    if (m.senderType === "SYSTEM") return add("s", m.body);
    add("b", m.body, m.senderType === "AGENT" ? m.senderName || "Support agent" : null);
  }
  function setTyping(on) {
    if (on && !typingEl) {
      typingEl = document.createElement("div");
      typingEl.className = "typing";
      typingEl.textContent = "Typing...";
      msgsEl.appendChild(typingEl);
      scroll();
    } else if (!on && typingEl) {
      typingEl.remove();
      typingEl = null;
    }
  }
  function endChat() {
    ended = true;
    token = null;
    try {
      localStorage.removeItem(LS);
    } catch (e) {}
    form.style.display = "none";
    add("s", "This chat has ended.");
    var b = document.createElement("button");
    b.className = "again";
    b.textContent = "Start a new chat";
    b.onclick = function () {
      msgsEl.innerHTML = "";
      seen = {};
      lastAt = null;
      ended = false;
      form.style.display = "flex";
      greet();
    };
    msgsEl.appendChild(b);
    scroll();
  }
  function poll() {
    if (!token || sending || ended) return;
    var q = "/messages?key=" + encodeURIComponent(KEY) + (lastAt ? "&after=" + encodeURIComponent(lastAt) : "");
    api(q).then(function (r) {
      if (r.status === 404) {
        token = null;
        try {
          localStorage.removeItem(LS);
        } catch (e) {}
        return;
      }
      if (!r.ok) return;
      r.data.messages.forEach(function (m) {
        render(m, false);
      });
      if (r.data.status === "CLOSED") endChat();
    });
  }
  function greet() {
    api("/config?key=" + encodeURIComponent(KEY)).then(function (r) {
      if (!r.ok) {
        host.style.display = "none";
        return;
      }
      title.textContent = r.data.orgName;
      add("b", r.data.greeting);
    });
  }
  function restore() {
    api("/messages?key=" + encodeURIComponent(KEY)).then(function (r) {
      if (r.ok) {
        r.data.messages.forEach(function (m) {
          render(m, false);
        });
        if (r.data.status === "CLOSED") endChat();
      } else {
        token = null;
        try {
          localStorage.removeItem(LS);
        } catch (e) {}
      }
    });
  }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || sending) return;
    input.value = "";
    sending = true;
    sendBtn.disabled = true;
    add("c", text);
    setTyping(true);
    api("/messages", { method: "POST", body: JSON.stringify({ key: KEY, body: text }) })
      .then(function (r) {
        sending = false;
        sendBtn.disabled = false;
        setTyping(false);
        if (r.status === 410) return endChat();
        if (!r.ok) return add("s", r.data.error || "Could not send. Please try again.");
        if (r.data.token) {
          token = r.data.token;
          try {
            localStorage.setItem(LS, token);
          } catch (e) {}
        }
        r.data.messages.forEach(function (m) {
          render(m, true);
        });
      })
      .catch(function () {
        sending = false;
        sendBtn.disabled = false;
        setTyping(false);
        add("s", "Connection problem. Please try again.");
      });
  });
  bubble.addEventListener("click", function () {
    open = !open;
    panel.classList.toggle("open", open);
    if (open) {
      input.focus();
      scroll();
    }
  });
  timer = setInterval(function () {
    if (open) poll();
  }, 3000);
  greet();
  if (token) restore();
})();
