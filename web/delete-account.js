(function () {
  "use strict";

  var API_BASE_URL = "https://habitpaw.harmony.engineer/api";

  var form = document.getElementById("delete-account-form");
  var emailInput = document.getElementById("email");
  var passwordInput = document.getElementById("password");
  var confirmCheckbox = document.getElementById("confirm-delete");
  var submitBtn = document.getElementById("submit-btn");
  var statusBox = document.getElementById("status-box");

  if (!form || !emailInput || !passwordInput || !confirmCheckbox || !submitBtn || !statusBox) {
    return;
  }

  function showStatus(type, message) {
    statusBox.textContent = message;
    statusBox.className = "status-box " + (type === "success" ? "status-success" : "status-error");
    statusBox.hidden = false;
  }

  function clearStatus() {
    statusBox.hidden = true;
    statusBox.textContent = "";
    statusBox.className = "status-box";
  }

  function mapErrorMessage(status, code) {
    if (status === 429 || code === "THROTTLED") {
      return "Çok fazla deneme yaptınız. Lütfen birkaç dakika bekleyip tekrar deneyin.";
    }
    if (status === 401 || code === "INVALID_CREDENTIALS" || code === "UNAUTHORIZED") {
      return "E-posta adresi veya parola hatalı.";
    }
    if (status === 400 || code === "VALIDATION_FAILED" || code === "VALIDATION_ERROR") {
      return "Lütfen geçerli bir e-posta adresi ve parola girin.";
    }
    return "İşlem tamamlanamadı (HTTP " + status + "). Lütfen daha sonra tekrar deneyin veya habitpaw@harmony.engineer adresine yazın.";
  }

  async function parseJsonSafe(res) {
    try {
      return await res.json();
    } catch (_err) {
      return null;
    }
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    clearStatus();

    var email = emailInput.value.trim();
    var password = passwordInput.value;

    if (!email || !emailInput.checkValidity()) {
      showStatus("error", "Lütfen geçerli bir e-posta adresi girin.");
      emailInput.focus();
      return;
    }

    if (!password) {
      showStatus("error", "Lütfen parolanızı girin.");
      passwordInput.focus();
      return;
    }

    if (!confirmCheckbox.checked) {
      showStatus("error", "Devam etmek için kalıcı silme onay kutusunu işaretlemelisiniz.");
      confirmCheckbox.focus();
      return;
    }

    submitBtn.disabled = true;
    var originalText = submitBtn.textContent;
    submitBtn.textContent = "İşlem yapılıyor...";

    try {
      var loginRes = await fetch(API_BASE_URL + "/auth/login", {
        method: "POST",
        mode: "cors",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({ email: email, password: password })
      });

      if (!loginRes.ok) {
        var loginErr = await parseJsonSafe(loginRes);
        var loginCode = loginErr && typeof loginErr.code === "string" ? loginErr.code : "";
        showStatus("error", mapErrorMessage(loginRes.status, loginCode));
        return;
      }

      var loginData = await parseJsonSafe(loginRes);
      var accessToken = loginData && typeof loginData.accessToken === "string" ? loginData.accessToken : "";
      if (!accessToken) {
        showStatus("error", "Oturum doğrulaması tamamlanamadı. Lütfen tekrar deneyin.");
        return;
      }

      var deleteRes = await fetch(API_BASE_URL + "/auth/me", {
        method: "DELETE",
        mode: "cors",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "Authorization": "Bearer " + accessToken
        },
        body: JSON.stringify({ password: password })
      });

      if (!deleteRes.ok) {
        var delErr = await parseJsonSafe(deleteRes);
        var delCode = delErr && typeof delErr.code === "string" ? delErr.code : "";
        showStatus("error", mapErrorMessage(deleteRes.status, delCode));
        return;
      }

      form.reset();
      submitBtn.hidden = true;
      showStatus(
        "success",
        "Hesabınız ve ilişkili tüm verileriniz kalıcı olarak silindi. Yedek kopyalar en fazla 14 gün içinde otomatik olarak temizlenecektir."
      );
    } catch (_networkErr) {
      showStatus(
        "error",
        "Sunucuya bağlanılamadı (ağ veya tarayıcı erişim/CORS hatası). İnternet bağlantınızı kontrol edip tekrar deneyin; sorun devam ederse habitpaw@harmony.engineer adresine yazabilirsiniz."
      );
    } finally {
      if (!submitBtn.hidden) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      }
    }
  });
})();
