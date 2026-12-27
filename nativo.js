/* SOLA nos aplicativos das lojas (iPhone/iPad pela App Store e Android pelo Google Play).
   No navegador e no app instalado pela tela inicial este arquivo não faz nada.

   - App para iPhone (Capacitor): o app abre o próprio site dentro de uma janela nativa.
     Nessa janela não existe notificação web (Push/Notification). Aqui o lembrete diário
     passa a ser agendado no próprio aparelho (plugin LocalNotifications), as telas
     "instale o app na tela de início" somem e a área do administrador fica escondida.
   - App para Android (Trusted Web Activity): roda no Chrome de verdade, então tudo
     funciona como no site; só marcamos a página para esconder o convite de instalação. */
(function () {
  "use strict";
  var cap = window.Capacitor;
  var nativo = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  var twa = /^android-app:\/\/br\.net\.solabiblia\.app/.test(document.referrer || "");
  try { if (twa) sessionStorage.setItem("sola:twa", "1"); else twa = sessionStorage.getItem("sola:twa") === "1"; } catch (e) {}
  if (!nativo && !twa) return;

  var html = document.documentElement;
  html.classList.add("app-loja", nativo ? "app-ios" : "app-android");
  window.SOLA_LOJA = nativo ? (cap.getPlatform ? cap.getPlatform() : "ios") : "android";

  /* Esconde convites de instalação e a entrada do administrador (não fazem sentido no app da loja). */
  var css = document.createElement("style");
  css.textContent = ".app-loja #installBtn,.app-loja #instTop,.app-loja .inst-steps,.app-loja .adm-entry{display:none!important}";
  (document.head || html).appendChild(css);

  /* O app da loja já está "instalado": o resto do SOLA deixa de pedir para instalar. */
  try { Object.defineProperty(navigator, "standalone", { configurable: true, get: function () { return true; } }); } catch (e) {}
  if (!nativo) return;

  /* ---------- Só no app para iPhone (Capacitor) ---------- */
  var LN = cap.Plugins && cap.Plugins.LocalNotifications;
  var PERM_KEY = "sola:lnPerm";
  function getPerm() { try { return localStorage.getItem(PERM_KEY) || "default"; } catch (e) { return "default"; } }
  function setPerm(p) { try { localStorage.setItem(PERM_KEY, p); } catch (e) {} }

  /* Notification mínimo, para o código do SOLA continuar igual. */
  if (LN && !("Notification" in window)) {
    var N = function (title, opt) {
      opt = opt || {};
      LN.schedule({ notifications: [{ id: 2, title: String(title || "SOLA"), body: String(opt.body || ""), schedule: { at: new Date(Date.now() + 1000) } }] }).catch(function () {});
    };
    Object.defineProperty(N, "permission", { get: getPerm });
    N.requestPermission = function () {
      return LN.requestPermissions().then(function (r) {
        var p = r && r.display === "granted" ? "granted" : r && r.display === "denied" ? "denied" : "default";
        setPerm(p); return p;
      }).catch(function () { return "default"; });
    };
    window.Notification = N;
    LN.checkPermissions().then(function (r) { if (r && r.display) setPerm(r.display === "prompt" ? "default" : r.display); }).catch(function () {});
  }

  /* Depois que o SOLA carregou: o lembrete diário vira notificação agendada no aparelho
     (chega mesmo com o app fechado), no horário escolhido em Notificações e lembrete diário. */
  function ajustar() {
    if (typeof Reminders === "undefined" || !LN) return;            // eslint-disable-line no-undef
    var R = Reminders;                                                 // eslint-disable-line no-undef
    if (typeof Push !== "undefined") { Push.iosNeedsInstall = function () { return false; }; } // eslint-disable-line no-undef
    R.schedule = function () {
      clearTimeout(R.timer);   // no app da loja o aviso é só o agendado no aparelho (sem aviso duplicado)
      var r = R.get();
      LN.cancel({ notifications: [{ id: 1 }] }).catch(function () {}).then(function () {
        if (!r.on || getPerm() !== "granted") return;
        var hm = String(r.time || "07:30").split(":");
        return LN.schedule({ notifications: [{
          id: 1,
          title: "Hora do seu tempo com a Palavra",
          body: "Texto do dia e devocional esperando por você no SOLA.",
          schedule: { on: { hour: Number(hm[0]) || 7, minute: Number(hm[1]) || 0 }, allowWhileIdle: true }
        }] });
      }).catch(function () {});
    };
    R.schedule();
  }
  if (document.readyState === "complete") ajustar(); else window.addEventListener("load", ajustar);
})();
