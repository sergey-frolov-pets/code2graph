/* Диагностика запуска Code2Graph.
 *
 * Подключается и в обычной сборке (index.html), и в single-file сборке
 * (scripts/lib/single-html-core.mjs вклеивает файл в шаблон). Задача —
 * не оставить пользователя с белым экраном.
 *
 * Важно: главный бандл ~0.7 МБ в gzip. На 3G это 15–20 с до монтирования,
 * поэтому «не запустился» показывается только при реальной ошибке или после
 * порога, зависящего от типа сети. Без ошибок пользователь видит «идёт загрузка».
 *
 * app.mount() в src/main.ts выставляет documentElement.dataset.c2gMounted = "1"
 * и data-c2g-stage (boot-enter → config-done → mounted).
 * Флаг значит только «модуль дошёл до mount». Сам экран появляется позже:
 * корневой компонент подгружает страницу отдельным чанком и до этого
 * рисует .app-boot-placeholder. Пока на месте нет настоящей страницы
 * (.app-shell и соседние корни), «запустился» не считаем — иначе сбой
 * чанка редактора оставляет пустой экран, а диагностика молчит.
 */
(function () {
  var errors = [];
  var box = null;
  var startedAt = Date.now();

  function conn() {
    return navigator.connection || {};
  }
  function mounted() {
    return document.documentElement.dataset.c2gMounted === "1";
  }
  function shellReady() {
    if (!mounted()) return false;
    var app = document.getElementById("app");
    if (!app) return false;
    return Boolean(
      app.querySelector(
        ".app-shell, .dashboard-embed, .site-page, .ai-chat-share-page, .preview-window, .app-boot-error",
      ),
    );
  }
  function stage() {
    return document.documentElement.dataset.c2gStage || "";
  }
  // Порог «пора показать состояние» зависит от сети: на 3G 15 с — это норма.
  function graceMs() {
    var type = String(conn().effectiveType || "");
    if (type === "slow-2g" || type === "2g") return 75000;
    if (type === "3g") return 45000;
    return 15000;
  }
  var RELOAD_KEY = "c2g-autoreload-at";
  // Старый index.html из кэша ссылается на чанки, которых после деплоя уже нет:
  // браузер получает 404 на App-*.js и приложение не стартует. Один раз
  // перезагружаем страницу с ?v=<время>, это идёт мимо кэша.
  function isModuleFetchError(text) {
    return /dynamically imported module|Importing a module script failed/i.test(text);
  }
  function autoReload() {
    var now = Date.now();
    var last = 0;
    try {
      last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    } catch (e) {
      last = 0;
    }
    if (now - last < 60000) return false;
    try {
      sessionStorage.setItem(RELOAD_KEY, String(now));
    } catch (e) {
      /* приватный режим */
    }
    var url = new URL(location.href);
    url.searchParams.set("v", String(now));
    location.replace(url.toString());
    return true;
  }
  function push(text) {
    if (errors.length < 6) errors.push(text);
  }
  function resourceReport() {
    try {
      var entries = performance.getEntriesByType("resource");
      var js = [];
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (!/\.(js|mjs)(\?|$)/.test(e.name)) continue;
        var name = e.name.split("?")[0].split("/").pop();
        js.push(
          name +
            " " +
            Math.round(e.duration) +
            "ms " +
            (e.transferSize ? Math.round(e.transferSize / 1024) + "KB" : "из кэша"),
        );
      }
      var tags = [];
      var scripts = document.querySelectorAll("script[src]");
      for (var j = 0; j < scripts.length; j++) {
        var src = scripts[j].getAttribute("src") || "";
        if (src.indexOf(".js") !== -1) tags.push(src.split("?")[0].split("/").pop());
      }
      // Незавершённые загрузки в resource entries не попадают — это нормально
      // на медленной сети, а не признак поломки.
      return (
        (js.length ? js.join("; ") : "js-запросов ещё нет (загрузка идёт)") +
        " || теги: " +
        (tags.length ? tags.join(", ") : "нет")
      );
    } catch (e) {
      return "нет данных";
    }
  }
  function describe(value) {
    if (!value) return "unknown";
    if (value.message) {
      return (
        value.message +
        (value.filename ? " @" + value.filename + ":" + value.lineno : "")
      );
    }
    return String(value);
  }
  function removeBox() {
    if (box && box.parentNode) box.parentNode.removeChild(box);
    box = null;
  }
  function ensureBox() {
    var app = document.getElementById("app");
    if (!app) return null;
    if (box && box.isConnected) return box;
    box = document.createElement("div");
    box.style.cssText =
      "position:fixed;z-index:100000;left:50%;top:12vh;transform:translateX(-50%);" +
      "width:min(34rem,calc(100% - 32px));padding:20px;font:14px/1.5 system-ui,sans-serif;color:#111;" +
      "background:#fff;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.18)";
    // До mount лоадер ещё наш. После mount #app принадлежит Vue:
    // подменять его узлы нельзя, из-за этого падает insertBefore и экран пустеет.
    var loader = mounted() ? null : app.querySelector(".app-boot-loader");
    if (loader) {
      loader.replaceWith(box);
    } else {
      document.body.appendChild(box);
    }
    return box;
  }
  function render() {
    if (shellReady()) {
      removeBox();
      return;
    }
    var app = document.getElementById("app");
    if (!app) return;
    var failed = errors.length > 0;
    var waited = Math.round((Date.now() - startedAt) / 1000);
    var el = ensureBox();
    if (!el) return;
    var c = conn();
    el.textContent = "";
    var title = document.createElement("div");
    title.textContent = failed ? "Code2Graph не запустился" : "Загружаем Code2Graph…";
    title.style.cssText = "font-weight:600;font-size:16px;margin-bottom:10px";
    el.appendChild(title);
    var info = document.createElement("pre");
    info.style.cssText =
      "white-space:pre-wrap;word-break:break-word;font:12px/1.6 ui-monospace,SFMono-Regular,monospace;margin:0";
    var lines = failed
      ? [
          "URL: " + location.href,
          "mounted: " + (mounted() ? "yes" : "no"),
          "стадия: " + (stage() || "нет (модуль не выполнялся)"),
          "сеть: " +
            (c.effectiveType || "?") +
            ", online=" +
            navigator.onLine,
          "UA: " + navigator.userAgent,
          "ошибки (" + errors.length + "):",
          errors.join("\n"),
          "js: " + resourceReport(),
        ]
      : [
          "идёт " + waited + " с",
          "сеть: " +
            (c.effectiveType || "?") +
            (c.downlink ? " (~" + c.downlink + " Мбит/с)" : "") +
            ", online=" +
            navigator.onLine,
          "стадия: " + (stage() || "модуль ещё не начал выполняться"),
          "первая загрузка тянет ~0,7 МБ — на 3G это 15–20 с, на 2G до минуты",
        ];
    info.textContent = lines.join("\n");
    el.appendChild(info);
    var button = document.createElement("button");
    button.textContent = failed ? "Перезагрузить без кэша" : "Перезагрузить";
    button.style.cssText =
      "margin-top:14px;padding:10px 16px;font:inherit;border-radius:8px;border:1px solid #0f6cbd;" +
      "background:#0f6cbd;color:#fff";
    button.onclick = function () {
      var url = new URL(location.href);
      url.searchParams.set("v", String(Date.now()));
      location.replace(url.toString());
    };
    el.appendChild(button);
  }

  // Первое отображение: сразу при ошибке, иначе по порогу сети.
  var tickTimer = 0;
  function startTicker() {
    if (tickTimer) return;
    tickTimer = setInterval(function () {
      if (shellReady()) {
        clearInterval(tickTimer);
        tickTimer = 0;
        removeBox();
        return;
      }
      if (box) render();
    }, 1000);
  }
  function scheduleShow() {
    startTicker();
    if (box) {
      render();
      return;
    }
    setTimeout(render, graceMs());
  }
  function checkMountedButEmpty() {
    var app = document.getElementById("app");
    if (!app || shellReady() || errors.length === 0) return;
    if (
      app.children.length === 0 ||
      app.querySelector(".app-boot-placeholder, .app-boot-loader")
    ) {
      push("приложение смонтировалось, но экран пуст");
      render();
    }
  }

  window.addEventListener(
    "error",
    function (event) {
      if (
        event &&
        event.target &&
        event.target !== window &&
        event.target.tagName
      ) {
        push(
          "resource " +
            event.target.tagName +
            " " +
            (event.target.src || event.target.href || ""),
        );
      } else {
        var text = describe(event && (event.error || event));
        push(text);
        if (isModuleFetchError(text) && autoReload()) return;
      }
      render();
    },
    true,
  );
  window.addEventListener("unhandledrejection", function (event) {
    var text = describe(event && event.reason);
    push("promise " + text);
    if (isModuleFetchError(text) && autoReload()) return;
    render();
  });
  setTimeout(scheduleShow, 2000);
  setTimeout(checkMountedButEmpty, 4000);
})();
