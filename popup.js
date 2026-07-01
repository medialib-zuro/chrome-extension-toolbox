(function () {
  'use strict';

  // ==================== Tab 切换 ====================
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');

  tabBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var tabName = btn.getAttribute('data-tab');
      tabBtns.forEach(function (b) { b.classList.remove('active'); });
      tabContents.forEach(function (c) { c.classList.remove('active'); });
      btn.classList.add('active');
      document.getElementById('tab-' + tabName).classList.add('active');
    });
  });

  // ==================== Toast 提示 ====================
  var toastTimer = null;
  function showToast(msg) {
    var toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove('show');
    }, 1500);
  }

  // ==================== 复制到剪贴板 ====================
  document.querySelectorAll('.btn-copy').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var targetId = btn.getAttribute('data-copy');
      var el = document.getElementById(targetId);
      if (!el) return;
      var text = el.textContent;
      navigator.clipboard.writeText(text).then(function () {
        showToast('已复制');
      }).catch(function () {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        showToast('已复制');
      });
    });
  });

  // ==================== 时间工具 ====================
  var paused = false;
  var timerId = null;

  function pad(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function updateCurrentTime() {
    if (paused) return;
    var now = new Date();
    var year = now.getFullYear();
    var month = pad(now.getMonth() + 1);
    var day = pad(now.getDate());
    var hours = pad(now.getHours());
    var mins = pad(now.getMinutes());
    var secs = pad(now.getSeconds());

    document.getElementById('current-time').textContent =
      year + '-' + month + '-' + day + ' ' + hours + ':' + mins + ':' + secs;

    var unixSeconds = Math.floor(now.getTime() / 1000);
    var unixMs = now.getTime();

    document.getElementById('current-unix-s').textContent = unixSeconds;
    document.getElementById('current-unix-ms').textContent = unixMs;
  }

  updateCurrentTime();
  timerId = setInterval(updateCurrentTime, 200);

  document.getElementById('btn-pause').addEventListener('click', function () {
    paused = !paused;
    var btn = document.getElementById('btn-pause');
    btn.textContent = paused ? '▶️' : '⏯️';
    if (!paused) {
      updateCurrentTime();
    }
  });

  // Unix 时间戳 → 当地时间
  document.getElementById('btn-unix-to-local').addEventListener('click', function () {
    var input = document.getElementById('unix-input').value.trim();
    var resultEl = document.getElementById('unix-to-local-result');
    if (!input) {
      resultEl.textContent = '请输入 Unix 时间戳';
      resultEl.className = 'result error';
      return;
    }
    var ts = parseInt(input, 10);
    if (isNaN(ts)) {
      resultEl.textContent = '无效的时间戳';
      resultEl.className = 'result error';
      return;
    }
    // 自动判断秒还是毫秒（10位=秒，13位=毫秒）
    if (input.length <= 10) {
      ts = ts * 1000;
    }
    var date = new Date(ts);
    if (isNaN(date.getTime())) {
      resultEl.textContent = '无效的时间戳';
      resultEl.className = 'result error';
      return;
    }
    var year = date.getFullYear();
    var month = pad(date.getMonth() + 1);
    var day = pad(date.getDate());
    var hours = pad(date.getHours());
    var mins = pad(date.getMinutes());
    var secs = pad(date.getSeconds());
    resultEl.textContent = year + '-' + month + '-' + day + ' ' + hours + ':' + mins + ':' + secs;
    resultEl.className = 'result';
  });

  // 当地时间 → Unix 时间戳
  document.getElementById('btn-local-to-unix').addEventListener('click', function () {
    var input = document.getElementById('local-datetime-input').value;
    var resultEl = document.getElementById('local-to-unix-result');
    if (!input) {
      resultEl.textContent = '请选择日期时间';
      resultEl.className = 'result error';
      return;
    }
    var date = new Date(input);
    var unixSeconds = Math.floor(date.getTime() / 1000);
    var unixMs = date.getTime();
    resultEl.innerHTML =
      'Unix 秒: <strong>' + unixSeconds + '</strong><br>' +
      'Unix 毫秒: <strong>' + unixMs + '</strong>';
    resultEl.className = 'result';
  });

  // 回车快捷触发 Unix → Local
  document.getElementById('unix-input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      document.getElementById('btn-unix-to-local').click();
    }
  });

  // ==================== Base64 编解码 ====================
  document.getElementById('btn-base64-encode').addEventListener('click', function () {
    var input = document.getElementById('base64-input').value;
    var output = document.getElementById('base64-output');
    if (!input) {
      output.value = '';
      return;
    }
    try {
      var encoded = btoa(unescape(encodeURIComponent(input)));
      output.value = encoded;
      output.className = '';
    } catch (e) {
      output.value = '编码失败: ' + e.message;
      output.className = 'error';
    }
  });

  document.getElementById('btn-base64-decode').addEventListener('click', function () {
    var input = document.getElementById('base64-input').value.trim();
    var output = document.getElementById('base64-output');
    if (!input) {
      output.value = '';
      return;
    }
    try {
      var decoded = decodeURIComponent(escape(atob(input)));
      output.value = decoded;
      output.className = '';
    } catch (e) {
      output.value = '解码失败，请检查输入是否为有效的 Base64 字符串';
      output.className = 'error';
    }
  });

  // ==================== URL 编解码 ====================
  document.getElementById('btn-url-encode').addEventListener('click', function () {
    var input = document.getElementById('url-input').value;
    var output = document.getElementById('url-output');
    if (!input) {
      output.value = '';
      return;
    }
    try {
      output.value = encodeURIComponent(input);
      output.className = '';
    } catch (e) {
      output.value = '编码失败: ' + e.message;
      output.className = 'error';
    }
  });

  document.getElementById('btn-url-decode').addEventListener('click', function () {
    var input = document.getElementById('url-input').value.trim();
    var output = document.getElementById('url-output');
    if (!input) {
      output.value = '';
      return;
    }
    try {
      output.value = decodeURIComponent(input);
      output.className = '';
    } catch (e) {
      output.value = '解码失败，请检查输入是否为有效的 URL 编码字符串';
      output.className = 'error';
    }
  });

  // ==================== JWT 解码 ====================
  function base64UrlDecode(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    var pad = str.length % 4;
    if (pad) {
      str += new Array(5 - pad).join('=');
    }
    return decodeURIComponent(escape(atob(str)));
  }

  function formatJson(obj) {
    return JSON.stringify(obj, null, 2);
  }

  function formatTimestamp(ts) {
    var date = new Date(ts * 1000);
    var year = date.getFullYear();
    var month = pad(date.getMonth() + 1);
    var day = pad(date.getDate());
    var hours = pad(date.getHours());
    var mins = pad(date.getMinutes());
    var secs = pad(date.getSeconds());
    return year + '-' + month + '-' + day + ' ' + hours + ':' + mins + ':' + secs;
  }

  document.getElementById('btn-jwt-decode').addEventListener('click', function () {
    var input = document.getElementById('jwt-input').value.trim();
    var output = document.getElementById('jwt-output');

    if (!input) {
      output.innerHTML = '<div class="jwt-placeholder">请粘贴 JWT Token 并点击解码</div>';
      return;
    }

    var parts = input.split('.');
    if (parts.length !== 3) {
      output.innerHTML = '<div class="jwt-placeholder error" style="color:#e74c3c;">无效的 JWT Token（应包含 header.payload.signature 三部分）</div>';
      return;
    }

    try {
      var headerJson = base64UrlDecode(parts[0]);
      var payloadJson = base64UrlDecode(parts[1]);
      var headerObj = JSON.parse(headerJson);
      var payloadObj = JSON.parse(payloadJson);

      var html = '';

      // Header
      html += '<div class="jwt-section">';
      html += '<div class="jwt-section-title">Header</div>';
      html += '<div class="jwt-section-content">' + escapeHtml(formatJson(headerObj)) + '</div>';
      html += '</div>';

      // Payload
      html += '<div class="jwt-section">';
      html += '<div class="jwt-section-title">Payload</div>';
      html += '<div class="jwt-section-content">';

      // 额外展示时间字段
      var timeFields = [];
      if (payloadObj.iat) timeFields.push('签发时间(iat): ' + formatTimestamp(payloadObj.iat));
      if (payloadObj.exp) {
        var expDate = new Date(payloadObj.exp * 1000);
        var isExpired = expDate < new Date();
        timeFields.push('过期时间(exp): ' + formatTimestamp(payloadObj.exp) + (isExpired ? ' <span style="color:#e74c3c;">[已过期]</span>' : ''));
      }
      if (payloadObj.nbf) timeFields.push('生效时间(nbf): ' + formatTimestamp(payloadObj.nbf));

      html += escapeHtml(formatJson(payloadObj));
      html += '</div>';

      if (timeFields.length > 0) {
        html += '<div class="jwt-section-content" style="margin-top:6px;">';
        html += timeFields.join('<br>');
        html += '</div>';
      }

      html += '</div>';

      // Signature
      html += '<div class="jwt-section">';
      html += '<div class="jwt-section-title">Signature</div>';
      html += '<div class="jwt-section-content" style="word-break:break-all;">' + escapeHtml(parts[2]) + '</div>';
      html += '</div>';

      output.innerHTML = html;
    } catch (e) {
      output.innerHTML = '<div class="jwt-placeholder" style="color:#e74c3c;">解码失败: ' + escapeHtml(e.message) + '</div>';
    }
  });

  function escapeHtml(str) {
    var div = document.createElement('div');
    div.appendChild(document.createTextNode(str));
    return div.innerHTML;
  }
})();