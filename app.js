(function () {
    'use strict';

    // 根据 URL 参数决定是否进入整页（fullpage）模式
    // popup 模式：直接以 popup.html / index.html 打开（无 ?mode=fullpage），body 保持小面板样式
    // 整页模式：background 以 index.html?mode=fullpage 打开，动态添加 page-mode class 启用全屏布局
    (function applyDisplayModeClass() {
        const params = new URLSearchParams(location.search);
        if (params.get('mode') === 'fullpage') {
            document.body.classList.add('page-mode');
        }
    })();

    /**
     * 获取国际化文本的快捷函数
     * @param {string} key - messages.json 中的 key
     * @returns {string} 对应语言的文本
     */
    function _(key) {
        return chrome.i18n.getMessage(key) || key;
    }

    /**
     * 遍历 DOM，将 __MSG_xxx__ 占位符替换为对应语言的文本
     */
    function localizeHtml() {
        const re = /__MSG_(\w+)__/g;

        // 替换文本节点中的占位符
        const walker = document.createTreeWalker(
            document.body,
            NodeFilter.SHOW_TEXT,
            null,
            false
        );
        const textNodes = [];
        while (walker.nextNode()) {
            textNodes.push(walker.currentNode);
        }
        textNodes.forEach(function (node) {
            node.textContent = node.textContent.replace(re, function (match, key) {
                return chrome.i18n.getMessage(key) || match;
            });
        });

        // 替换 <title> 中的占位符（位于 head，不在 body 内）
        if (document.title && document.title.indexOf('__MSG_') !== -1) {
            document.title = document.title.replace(re, function (match, key) {
                return chrome.i18n.getMessage(key) || match;
            });
        }

        // 替换属性中的占位符（placeholder、title 等）
        const attrNames = ['placeholder', 'title', 'aria-label'];
        document.querySelectorAll('*').forEach(function (el) {
            attrNames.forEach(function (attr) {
                const val = el.getAttribute(attr);
                if (val && val.indexOf('__MSG_') !== -1) {
                    el.setAttribute(attr, val.replace(re, function (match, key) {
                        return chrome.i18n.getMessage(key) || match;
                    }));
                }
            });
        });
    }

    // 页面加载时执行本地化
    localizeHtml();

    // ==================== 自动保存输入内容 ====================
    const STORAGE_KEY = 'popupState';

    // 需要自动保存的输入框 / textarea 的 id 列表
    const AUTO_SAVE_IDS = [
        'unix-input',
        'base64-input',
        'base64-output',
        'url-input',
        'url-output',
        'jwt-input',
        'jwt-payload-input',
        'jwt-secret-input',
        'jwt-encode-output',
        'json-input',
        'json-output',
        'pwd-output'
    ];

    // 从 storage 恢复输入内容和 tab 状态
    chrome.storage.local.get(STORAGE_KEY, function (result) {
        const state = result[STORAGE_KEY] || {};
        // 恢复输入框内容
        AUTO_SAVE_IDS.forEach(function (id) {
            const el = document.getElementById(id);
            if (el && state[id] !== undefined) {
                el.value = state[id];
            }
        });
        // 恢复 tab 状态
        if (state.activeTab) {
            const tabBtn = document.querySelector('.tab-btn[data-tab="' + state.activeTab + '"], .nav-btn[data-tab="' + state.activeTab + '"]');
            if (tabBtn) tabBtn.click();
        }
    });

    // 输入变化时自动保存（防抖 300ms）
    let saveTimer = null;
    function autoSave() {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(function () {
            const data = {};
            AUTO_SAVE_IDS.forEach(function (id) {
                const el = document.getElementById(id);
                if (el) data[id] = el.value;
            });
            // 保存当前 active tab
            const activeTab = document.querySelector('.tab-btn.active, .nav-btn.active');
            if (activeTab) data.activeTab = activeTab.getAttribute('data-tab');
            chrome.storage.local.set({ [STORAGE_KEY]: data });
        }, 300);
    }

    // 给所有输入框绑定 input 事件
    AUTO_SAVE_IDS.forEach(function (id) {
        const el = document.getElementById(id);
        if (el) el.addEventListener('input', autoSave);
    });

    // ==================== 工具函数 ====================

    function pad(n) {
        return n < 10 ? '0' + n : '' + n;
    }

    function utf8ToBase64(str) {
        const bytes = new TextEncoder().encode(str);
        const binStr = Array.from(bytes, function (b) { return String.fromCodePoint(b); }).join('');
        return btoa(binStr);
    }

    function base64ToUtf8(str) {
        const binStr = atob(str);
        const bytes = Uint8Array.from(binStr, function (c) { return c.codePointAt(0); });
        return new TextDecoder().decode(bytes);
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.appendChild(document.createTextNode(str));
        return div.innerHTML;
    }

    // ==================== Tab 切换（同时支持 popup 的 .tab-btn 与整页的 .nav-btn）====================
    const tabBtns = document.querySelectorAll('.tab-btn, .nav-btn');
    const tabContents = document.querySelectorAll('.tab-content');

    tabBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
            const tabName = btn.getAttribute('data-tab');
            tabBtns.forEach(function (b) { b.classList.remove('active'); });
            tabContents.forEach(function (c) { c.classList.remove('active'); });
            // 同步另一种导航的 active 状态
            document.querySelectorAll('.tab-btn[data-tab="' + tabName + '"], .nav-btn[data-tab="' + tabName + '"]')
                .forEach(function (b) { b.classList.add('active'); });
            document.getElementById('tab-' + tabName).classList.add('active');
        });
    });

    // Tab 切换时也触发保存
    tabBtns.forEach(function (btn) {
        btn.addEventListener('click', autoSave);
    });

    // ==================== Encode 子 Tab 切换 ====================
    const encodeTabBtns = document.querySelectorAll('.encode-tab-btn');
    const encodeTabContents = document.querySelectorAll('.encode-tab-content');

    encodeTabBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
            const tabName = btn.getAttribute('data-encode-tab');
            encodeTabBtns.forEach(function (b) { b.classList.remove('active'); });
            encodeTabContents.forEach(function (c) { c.classList.remove('active'); });
            btn.classList.add('active');
            document.getElementById('encode-tab-' + tabName).classList.add('active');
        });
    });

    // ==================== Toast 提示 ====================
    let toastTimer = null;

    function showToast(msg) {
        let toast = document.getElementById('toast');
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
            const targetId = btn.getAttribute('data-copy');
            const el = document.getElementById(targetId);
            if (!el) return;
            const text = el.value || el.textContent;
            navigator.clipboard.writeText(text).then(function () {
                showToast(_('toastCopied'));
            }).catch(function () {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.left = '-9999px';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
                showToast(_('toastCopied'));
            });
        });
    });

    // ==================== 时间工具 ====================
    let paused = false;
    let timerId = null;

    function updateCurrentTime() {
        if (paused) return;
        const now = new Date();
        const year = now.getFullYear();
        const month = pad(now.getMonth() + 1);
        const day = pad(now.getDate());
        const hours = pad(now.getHours());
        const mins = pad(now.getMinutes());
        const secs = pad(now.getSeconds());

        document.getElementById('current-time').textContent =
            year + '-' + month + '-' + day + ' ' + hours + ':' + mins + ':' + secs;

        const unixSeconds = Math.floor(now.getTime() / 1000);
        const unixMs = now.getTime();

        document.getElementById('current-unix-s').textContent = unixSeconds;
        document.getElementById('current-unix-ms').textContent = unixMs;
    }

    updateCurrentTime();
    timerId = setInterval(updateCurrentTime, 200);

    document.getElementById('btn-pause').addEventListener('click', function () {
        paused = !paused;
        const btn = document.getElementById('btn-pause');
        btn.textContent = paused ? '▶️' : '⏯️';
        if (!paused) {
            updateCurrentTime();
        }
    });

    // Unix 时间戳 → 当地时间
    document.getElementById('btn-unix-to-local').addEventListener('click', function () {
        const input = document.getElementById('unix-input').value.trim();
        const resultEl = document.getElementById('unix-to-local-result');
        if (!input) {
            resultEl.textContent = _('errorEnterUnix');
            resultEl.className = 'result error';
            return;
        }
        let ts = parseInt(input, 10);
        if (isNaN(ts)) {
            resultEl.textContent = _('errorInvalidTimestamp');
            resultEl.className = 'result error';
            return;
        }
        if (input.length <= 10) {
            ts = ts * 1000;
        }
        const date = new Date(ts);
        if (isNaN(date.getTime())) {
            resultEl.textContent = _('errorInvalidTimestamp');
            resultEl.className = 'result error';
            return;
        }
        const year = date.getFullYear();
        const month = pad(date.getMonth() + 1);
        const day = pad(date.getDate());
        const hours = pad(date.getHours());
        const mins = pad(date.getMinutes());
        const secs = pad(date.getSeconds());
        resultEl.textContent = year + '-' + month + '-' + day + ' ' + hours + ':' + mins + ':' + secs;
        resultEl.className = 'result';
    });

    // 当地时间 → Unix 时间戳
    document.getElementById('btn-local-to-unix').addEventListener('click', function () {
        const input = document.getElementById('local-datetime-input').value;
        const resultEl = document.getElementById('local-to-unix-result');
        if (!input) {
            resultEl.textContent = _('errorSelectDatetime');
            resultEl.className = 'result error';
            return;
        }
        const date = new Date(input);
        const unixSeconds = Math.floor(date.getTime() / 1000);
        const unixMs = date.getTime();
        resultEl.innerHTML =
            _('unixSecLabel') + ': <strong>' + unixSeconds + '</strong><br>' +
            _('unixMsLabel') + ': <strong>' + unixMs + '</strong>';
        resultEl.className = 'result';
    });

    // 回车快捷触发 Unix → Local
    document.getElementById('unix-input').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
            document.getElementById('btn-unix-to-local').click();
        }
    });

    // datetime-local 默认值设为当前时间
    (function setDefaultDatetime() {
        const now = new Date();
        const year = now.getFullYear();
        const month = pad(now.getMonth() + 1);
        const day = pad(now.getDate());
        const hours = pad(now.getHours());
        const mins = pad(now.getMinutes());
        document.getElementById('local-datetime-input').value =
            year + '-' + month + '-' + day + 'T' + hours + ':' + mins;
    })();

    // ==================== Base64 编解码 ====================
    document.getElementById('btn-base64-encode').addEventListener('click', function () {
        const input = document.getElementById('base64-input').value;
        const output = document.getElementById('base64-output');
        if (!input) {
            output.value = '';
            return;
        }
        try {
            output.value = utf8ToBase64(input);
            output.className = '';
        } catch (e) {
            output.value = _('errorEncodeFailed') + e.message;
            output.className = 'error';
        }
    });

    document.getElementById('btn-base64-decode').addEventListener('click', function () {
        const input = document.getElementById('base64-input').value.trim();
        const output = document.getElementById('base64-output');
        if (!input) {
            output.value = '';
            return;
        }
        try {
            output.value = base64ToUtf8(input);
            output.className = '';
        } catch (e) {
            output.value = _('errorDecodeBase64');
            output.className = 'error';
        }
    });

    // ==================== URL 编解码 ====================
    document.getElementById('btn-url-encode').addEventListener('click', function () {
        const input = document.getElementById('url-input').value;
        const output = document.getElementById('url-output');
        if (!input) {
            output.value = '';
            return;
        }
        try {
            output.value = encodeURIComponent(input);
            output.className = '';
        } catch (e) {
            output.value = _('errorEncodeFailed') + e.message;
            output.className = 'error';
        }
    });

    document.getElementById('btn-url-decode').addEventListener('click', function () {
        const input = document.getElementById('url-input').value.trim();
        const output = document.getElementById('url-output');
        if (!input) {
            output.value = '';
            return;
        }
        try {
            output.value = decodeURIComponent(input);
            output.className = '';
        } catch (e) {
            output.value = _('errorDecodeUrl');
            output.className = 'error';
        }
    });

    // ==================== JWT 工具函数 ====================

    /**
     * 将字符串编码为 Base64Url（无填充）
     * @param {string} str
     * @returns {string}
     */
    function base64UrlEncode(str) {
        const bytes = new TextEncoder().encode(str);
        const binStr = Array.from(bytes, function (b) { return String.fromCodePoint(b); }).join('');
        return btoa(binStr).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    /**
     * 将 Uint8Array 编码为 Base64Url（无填充），用于签名结果
     * @param {Uint8Array} bytes
     * @returns {string}
     */
    function base64UrlEncodeBytes(bytes) {
        const binStr = Array.from(bytes, function (b) { return String.fromCodePoint(b); }).join('');
        return btoa(binStr).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function base64UrlDecode(str) {
        str = str.replace(/-/g, '+').replace(/_/g, '/');
        const padLen = str.length % 4;
        if (padLen) {
            str += new Array(5 - padLen).join('=');
        }
        return base64ToUtf8(str);
    }

    /**
     * 使用 HMAC-SHA256 对数据进行签名
     * @param {string} secret - 密钥
     * @param {string} data - 待签名数据
     * @returns {Promise<string>} Base64Url 编码的签名
     */
    async function hmacSha256Sign(secret, data) {
        const encoder = new TextEncoder();
        const cryptoKey = await crypto.subtle.importKey(
            'raw',
            encoder.encode(secret),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
        );
        const signature = await crypto.subtle.sign(
            'HMAC',
            cryptoKey,
            encoder.encode(data)
        );
        return base64UrlEncodeBytes(new Uint8Array(signature));
    }

    function formatJson(obj) {
        return JSON.stringify(obj, null, 2);
    }

    function formatTimestamp(ts) {
        const date = new Date(ts * 1000);
        const year = date.getFullYear();
        const month = pad(date.getMonth() + 1);
        const day = pad(date.getDate());
        const hours = pad(date.getHours());
        const mins = pad(date.getMinutes());
        const secs = pad(date.getSeconds());
        return year + '-' + month + '-' + day + ' ' + hours + ':' + mins + ':' + secs;
    }

    document.getElementById('btn-jwt-decode').addEventListener('click', function () {
        const input = document.getElementById('jwt-input').value.trim();
        const output = document.getElementById('jwt-output');

        if (!input) {
            output.innerHTML = '<div class="jwt-placeholder">' + escapeHtml(_('jwtPasteHint')) + '</div>';
            return;
        }

        const parts = input.split('.');
        if (parts.length !== 3) {
            output.innerHTML = '<div class="jwt-placeholder" style="color:#e74c3c;">' + escapeHtml(_('jwtInvalid')) + '</div>';
            return;
        }

        try {
            const headerJson = base64UrlDecode(parts[0]);
            const payloadJson = base64UrlDecode(parts[1]);
            const headerObj = JSON.parse(headerJson);
            const payloadObj = JSON.parse(payloadJson);

            let html = '';

            // Header
            html += '<div class="jwt-section">';
            html += '<div class="jwt-section-title">Header</div>';
            html += '<div class="jwt-section-content">' + escapeHtml(formatJson(headerObj)) + '</div>';
            html += '</div>';

            // Payload
            html += '<div class="jwt-section">';
            html += '<div class="jwt-section-title">Payload</div>';
            html += '<div class="jwt-section-content">';

            const timeFields = [];
            if (payloadObj.iat) timeFields.push(_('jwtIat') + formatTimestamp(payloadObj.iat));
            if (payloadObj.exp) {
                const expDate = new Date(payloadObj.exp * 1000);
                const isExpired = expDate < new Date();
                timeFields.push(_('jwtExp') + formatTimestamp(payloadObj.exp) + (isExpired ? ' <span style="color:#e74c3c;">' + _('jwtExpired') + '</span>' : ''));
            }
            if (payloadObj.nbf) timeFields.push(_('jwtNbf') + formatTimestamp(payloadObj.nbf));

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
            output.innerHTML = '<div class="jwt-placeholder" style="color:#e74c3c;">' + _('jwtDecodeFailed') + escapeHtml(e.message) + '</div>';
        }
    });

    // JWT 编码
    document.getElementById('btn-jwt-encode').addEventListener('click', async function () {
        const payloadInput = document.getElementById('jwt-payload-input').value.trim();
        const secret = document.getElementById('jwt-secret-input').value;
        const output = document.getElementById('jwt-encode-output');

        if (!payloadInput) {
            output.value = '';
            return;
        }

        // 解析 Payload JSON
        let payloadObj;
        try {
            payloadObj = JSON.parse(payloadInput);
        } catch (e) {
            output.value = _('jwtPayloadInvalid');
            output.className = 'error';
            return;
        }

        try {
            const header = { alg: 'HS256', typ: 'JWT' };
            const headerB64 = base64UrlEncode(JSON.stringify(header));
            const payloadB64 = base64UrlEncode(JSON.stringify(payloadObj));
            const signingInput = headerB64 + '.' + payloadB64;

            let token;
            if (secret) {
                // 有密钥 → 生成带签名的完整 JWT
                const signature = await hmacSha256Sign(secret, signingInput);
                token = signingInput + '.' + signature;
            } else {
                // 无密钥 → 生成未签名 JWT（签名部分留空）
                token = signingInput + '.';
            }

            output.value = token;
            output.className = '';
        } catch (e) {
            output.value = _('jwtEncodeFailed') + e.message;
            output.className = 'error';
        }

    });

    // ==================== JSON 校验 / 格式化 ====================
    const jsonInput = document.getElementById('json-input');
    const jsonOutput = document.getElementById('json-output');
    const jsonStatus = document.getElementById('json-status');
    const jsonIndentSelect = document.getElementById('json-indent');

    function getJsonIndent() {
        const val = jsonIndentSelect.value;
        return val === '\\t' ? '\t' : parseInt(val, 10);
    }

    function setJsonStatus(msg, isError) {
        jsonStatus.textContent = msg;
        jsonStatus.className = 'json-status' + (isError ? ' error' : ' success');
    }

    // 格式化（美化）JSON
    document.getElementById('btn-json-format').addEventListener('click', function () {
        const input = jsonInput.value.trim();
        if (!input) {
            jsonOutput.value = '';
            setJsonStatus(_('jsonEmptyHint'), false);
            return;
        }
        try {
            const obj = JSON.parse(input);
            jsonOutput.value = JSON.stringify(obj, null, getJsonIndent());
            jsonOutput.className = '';
            setJsonStatus(_('jsonValidMsg'), false);
        } catch (e) {
            jsonOutput.value = '';
            jsonOutput.className = 'error';
            setJsonStatus(_('jsonErrorPrefix') + e.message, true);
        }
    });

    // 校验 JSON 合法性（不修改输出内容）
    document.getElementById('btn-json-validate').addEventListener('click', function () {
        const input = jsonInput.value.trim();
        if (!input) {
            setJsonStatus(_('jsonEmptyHint'), false);
            return;
        }
        try {
            JSON.parse(input);
            setJsonStatus(_('jsonValidMsg'), false);
        } catch (e) {
            setJsonStatus(_('jsonErrorPrefix') + e.message, true);
        }
    });

    // 压缩（去除多余空白）JSON
    document.getElementById('btn-json-minify').addEventListener('click', function () {
        const input = jsonInput.value.trim();
        if (!input) {
            jsonOutput.value = '';
            setJsonStatus(_('jsonEmptyHint'), false);
            return;
        }
        try {
            const obj = JSON.parse(input);
            jsonOutput.value = JSON.stringify(obj);
            jsonOutput.className = '';
            setJsonStatus(_('jsonValidMsg'), false);
        } catch (e) {
            jsonOutput.value = '';
            jsonOutput.className = 'error';
            setJsonStatus(_('jsonErrorPrefix') + e.message, true);
        }
    });

    // 回车快捷格式化（Ctrl/Cmd + Enter）
    jsonInput.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            document.getElementById('btn-json-format').click();
        }
    });

    // ==================== 随机密码生成器 ====================

    const UPPERCASE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const LOWERCASE_CHARS = 'abcdefghijklmnopqrstuvwxyz';
    const NUMBER_CHARS = '0123456789';
    const SYMBOL_CHARS = '!@#$%^&*';

    function generatePassword(length, includeUppercase, includeLowercase, includeNumbers, includeSymbols) {
        let charset = '';
        let password = '';

        if (includeUppercase) charset += UPPERCASE_CHARS;
        if (includeLowercase) charset += LOWERCASE_CHARS;
        if (includeNumbers) charset += NUMBER_CHARS;
        if (includeSymbols) charset += SYMBOL_CHARS;

        if (charset === '') return '';

        // 确保至少从每个选中的字符集中选一个字符
        if (includeUppercase) password += getRandomCharFrom(UPPERCASE_CHARS);
        if (includeLowercase) password += getRandomCharFrom(LOWERCASE_CHARS);
        if (includeNumbers) password += getRandomCharFrom(NUMBER_CHARS);
        if (includeSymbols) password += getRandomCharFrom(SYMBOL_CHARS);

        // 填充剩余长度
        const remainingLength = length - password.length;
        for (let i = 0; i < remainingLength; i++) {
            password += getRandomCharFrom(charset);
        }

        // 打乱密码顺序（Fisher-Yates 洗牌）
        password = shuffleString(password);
        return password;
    }

    function getRandomCharFrom(charset) {
        const array = new Uint32Array(1);
        crypto.getRandomValues(array);
        return charset[array[0] % charset.length];
    }

    function shuffleString(str) {
        const array = str.split('');
        for (let i = array.length - 1; i > 0; i--) {
            const array2 = new Uint32Array(1);
            crypto.getRandomValues(array2);
            const j = array2[0] % (i + 1);
            [array[i], array[j]] = [array[j], array[i]];
        }
        return array.join('');
    }

    document.getElementById('btn-pwd-generate').addEventListener('click', function () {
        let length = parseInt(document.getElementById('pwd-length').value, 10);
        length = Math.max(4, Math.min(128, length));

        const includeUppercase = document.getElementById('pwd-uppercase').checked;
        const includeLowercase = document.getElementById('pwd-lowercase').checked;
        const includeNumbers = document.getElementById('pwd-numbers').checked;
        const includeSymbols = document.getElementById('pwd-symbols').checked;

        if (!includeUppercase && !includeLowercase && !includeNumbers && !includeSymbols) {
            document.getElementById('pwd-output').value = '';
            return;
        }

        const password = generatePassword(length, includeUppercase, includeLowercase, includeNumbers, includeSymbols);
        document.getElementById('pwd-output').value = password;
        autoSave();
    });

    // ==================== 显示方式切换（弹出 / 独立页面）====================
    const DISPLAY_KEY = 'displayMode';
    const displayToggles = document.querySelectorAll('.display-toggle input[type="checkbox"]');
    const displayTexts = document.querySelectorAll('.display-toggle-text');

    function syncDisplayText(checked) {
        displayTexts.forEach(function (el) {
            el.textContent = checked ? _('displayPage') : _('displayPopup');
        });
    }

    // 恢复开关状态
    chrome.storage.local.get(DISPLAY_KEY, function (result) {
        const mode = result[DISPLAY_KEY] || 'popup';
        const checked = (mode === 'page');
        displayToggles.forEach(function (el) { el.checked = checked; });
        syncDisplayText(checked);
    });

    displayToggles.forEach(function (toggle) {
        toggle.addEventListener('change', function () {
            const mode = toggle.checked ? 'page' : 'popup';
            displayToggles.forEach(function (el) { el.checked = toggle.checked; });
            chrome.storage.local.set({ [DISPLAY_KEY]: mode });
            syncDisplayText(toggle.checked);

            const isPage = document.body.classList.contains('page-mode');

            if (mode === 'page') {
                if (!isPage) {
                    // 从弹窗切到整页：立即打开整页标签页并关闭弹窗，避免"下次点击才生效"
                    showToast(_('displayModePageHint'));
                    chrome.tabs.create({ url: chrome.runtime.getURL('index.html?mode=fullpage') }, function () {
                        window.close();
                    });
                } else {
                    showToast(_('displayModePageHint'));
                }
            } else {
                if (isPage) {
                    // 从整页切回弹窗：关闭整页，下次点击图标即为弹窗
                    showToast(_('displayModePopupHint'));
                    setTimeout(function () {
                        chrome.tabs.getCurrent(function (tab) {
                            if (tab && tab.id) chrome.tabs.remove(tab.id);
                        });
                    }, 800);
                } else {
                    // 弹窗内切回弹窗：无需额外动作，关闭弹窗即可
                    window.close();
                }
            }
        });
    });
})();
