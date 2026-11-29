/* Диагностика запуска Code2Graph.
 *
 * Подключается и в обычной сборке (index.html), и в single-file сборке
 * (scripts/lib/single-html-core.mjs вклеивает файл в шаблон). Задача —
 * не оставить пользователя с белым экраном: если приложение не смонтировалось
 * за 10 секунд или поймали ошибку, показать причину и кнопку перезагрузки.
 *
 * app.mount() в src/main.ts выставляет documentElement.dataset.c2gMounted = "1".
 */
(function () {
  var errors = [];
  var showTimer = 0;

  function mounted() {
    return document.documentElement.dataset.c2gMounted === "1";
  }
  function push(text) {
    if (errors.length < 6) errors.push(text);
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
  function show() {
    var app = document.getElementById("app");
    if (!app || app.dataset.c2gDiag === "1") return;
    var loader = app.querySelector(".app-boot-loader");
    var empty = (app.textContent || "").trim() === "";
    if (!loader && !empty) return;
    app.dataset.c2gDiag = "1";
    var box = document.createElement("div");
    box.style.cssText =
      "max-width:34rem;margin:0 auto;padding:20px;font:14px/1.5 system-ui,sans-serif;color:#111;" +
      "background:#fff;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.12)";
    var title = document.createElement("div");
    title.textContent = "Code2Graph не запустился";
    title.style.cssText =
      "font-weight:600;font-size:16px;margin-bottom:10px";
    box.appendChild(title);
    var info = document.createElement("pre");
    info.style.cssText =
      "white-space:pre-wrap;word-break:break-word;font:12px/1.6 ui-monospace,SFMono-Regular,monospace;margin:0";
    var conn = navigator.connection;
    info.textContent = [
      "URL: " + location.href,
      "mounted: " + (mounted() ? "yes" : "no"),
      "сеть: " +
        (conn && conn.effectiveType ? conn.effectiveType : "?") +
        ", online=" +
        navigator.onLine,
      "UA: " + navigator.userAgent,
      "ошибки (" + errors.length + "):",
      errors.length ? errors.join("\n") : "нет перехваченных ошибок",
    ].join("\n");
    box.appendChild(info);
    var button = document.createElement("button");
    button.textContent = "Перезагрузить без кэша";
    button.style.cssText =
      "margin-top:14px;padding:10px 16px;font:inherit;border-radius:8px;border:1px solid #0f6cbd;" +
      "background:#0f6cbd;color:#fff";
    button.onclick = function () {
      var url = new URL(location.href);
      url.searchParams.set("v", String(Date.now()));
      location.replace(url.toString());
    };
    box.appendChild(button);
    if (loader) {
      loader.replaceWith(box);
    } else {
      app.appendChild(box);
    }
  }
  function scheduleShow() {
    if (showTimer) return;
    showTimer = setTimeout(function () {
      showTimer = 0;
      show();
    }, 600);
  }
  function checkMountedButEmpty() {
    var app = document.getElementById("app");
    if (!app || app.dataset.c2gDiag === "1") return;
    if (mounted() && app.children.length === 0) {
      push("приложение смонтировалось, но #app пуст");
      show();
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
        push(describe(event && (event.error || event)));
      }
      scheduleShow();
    },
    true,
  );
  window.addEventListener("unhandledrejection", function (event) {
    push("promise " + describe(event && event.reason));
    scheduleShow();
  });
  setTimeout(show, 10000);
  setTimeout(checkMountedButEmpty, 4000);
})();
