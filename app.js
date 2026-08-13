(function () {
    'use strict';

    // 根据 URL 参数决定是否进入整页（fullpage）模式
    // popup 模式：直接以 popup.html / index.html 打开（无 ?mode=fullpage），body 保持小面板样式
    // 整页模式：background 以 index.html?mode=fullpage 打开，动态添加 page-mode class 启用全屏布局
    let pendingTool = null;
    (function applyDisplayModeClass() {
        const params = new URLSearchParams(location.search);
        if (params.get('mode') === 'fullpage') {
            document.body.classList.add('page-mode');
        }
        pendingTool = params.get('tool'); // 整页打开时自动定位到指定工具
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
        // 整页通过 ?tool=xxx 打开时，强制定位到该工具
        if (pendingTool) {
            const toolBtn = document.querySelector('.tab-btn[data-tab="' + pendingTool + '"], .nav-btn[data-tab="' + pendingTool + '"]');
            if (toolBtn) toolBtn.click();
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

    // ==================== 视频解析（MP4 / MOV）====================
    (function setupMediaTab() {
        const SUPPORTED = /\.(mp4|mov)$/i;
        const dropEl = document.getElementById('media-drop');
        const fileInput = document.getElementById('media-file');
        const pickBtn = document.getElementById('media-pick');
        const metaEl = document.getElementById('media-meta');
        const containerEl = document.getElementById('media-container');
        const tracksEl = document.getElementById('media-tracks');
        const canvas = document.getElementById('media-bitrate-canvas');
        const windowInput = document.getElementById('media-window');
        const windowVal = document.getElementById('media-window-val');
        const chartJson = document.getElementById('media-chart-json');
        const statPeak = document.getElementById('media-stat-peak');
        const statAvg = document.getElementById('media-stat-avg');
        const statMin = document.getElementById('media-stat-min');
        if (!fileInput) return;

        let currentSamples = null; // { video: [{t,dur,size}], audio: [...] }
        let currentDuration = 0;
        let currentSize = 0;
        let currentFileName = '';

        function fmtSize(bytes) {
            if (bytes >= 1024 * 1024 * 1024) return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
            if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + ' MB';
            if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
            return bytes + ' B';
        }

        function fmtBitrate(bps) {
            if (bps >= 1e6) return (bps / 1e6).toFixed(2) + ' Mbps';
            if (bps >= 1e3) return (bps / 1e3).toFixed(0) + ' kbps';
            return Math.round(bps) + ' bps';
        }

        function fmtDuration(sec) {
            if (!isFinite(sec)) return '--';
            const h = Math.floor(sec / 3600);
            const m = Math.floor((sec % 3600) / 60);
            const s = Math.floor(sec % 60);
            const ms = Math.round((sec - Math.floor(sec)) * 1000);
            const pad2 = function (n) { return n < 10 ? '0' + n : '' + n; };
            return (h > 0 ? h + ':' : '') + pad2(m) + ':' + pad2(s) + '.' + pad2(Math.floor(ms / 10));
        }

        function showError(msg) {
            metaEl.innerHTML = '<div class="media-err">' + msg + '</div>';
        }

        pickBtn.addEventListener('click', function () { fileInput.click(); });
        dropEl.addEventListener('dragover', function (e) { e.preventDefault(); dropEl.classList.add('over'); });
        dropEl.addEventListener('dragleave', function () { dropEl.classList.remove('over'); });
        dropEl.addEventListener('drop', function (e) {
            e.preventDefault();
            dropEl.classList.remove('over');
            if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
        });
        fileInput.addEventListener('change', function () {
            if (fileInput.files && fileInput.files[0]) handleFile(fileInput.files[0]);
        });

        function handleFile(file) {
            metaEl.innerHTML = '';
            containerEl.innerHTML = '';
            tracksEl.innerHTML = '';
            currentSamples = null;
            currentFileName = file.name || '';

            const name = currentFileName;
            if (!SUPPORTED.test(name) && file.type !== 'video/mp4' && file.type !== 'video/quicktime') {
                showError(_('mediaUnsupported'));
                return;
            }

            metaEl.innerHTML =
                '<div class="kv-row"><dt>' + _('mediaFileName') + '</dt><dd>' + escapeHtml(name) + '</dd></div>' +
                '<div class="kv-row"><dt>' + _('mediaFileSize') + '</dt><dd>' + fmtSize(file.size) + '</dd></div>' +
                '<div class="kv-row"><dt>' + _('mediaFileType') + '</dt><dd>' + (file.type || '—') + '</dd></div>';
            metaEl.style.display = 'block';

            const reader = new FileReader();
            reader.onload = function () {
                try {
                    parseBuffer(new Uint8Array(reader.result));
                } catch (err) {
                    showError(_('mediaParseError') + err.message);
                }
            };
            reader.onerror = function () { showError(_('mediaParseError') + 'read failed'); };
            reader.readAsArrayBuffer(file);
        }

        function escapeHtml(s) {
            return String(s).replace(/[&<>"']/g, function (c) {
                return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
            });
        }

        function parseBuffer(uint8) {
            if (typeof MP4Box === 'undefined') {
                showError(_('mediaLibMissing'));
                return;
            }
            const mp4 = MP4Box.createFile();
            let fileSize = uint8.byteLength;
            let pending = 0;
            let gotReady = false;
            let extractionDone = 0;
            let totalTracks = 0;
            const sampleStore = { video: [], audio: [] };

            mp4.onError = function (e) { showError(_('mediaParseError') + e); };

            mp4.onReady = function (info) {
                gotReady = true;
                currentDuration = info.duration / info.timescale;
                currentSize = fileSize;
                renderContainer(info, fileSize);
                renderTracks(info);

                // 逐轨提取 sample 用于精确码率曲线
                const tracks = info.tracks || [];
                totalTracks = tracks.length;
                if (totalTracks === 0) { currentSamples = null; drawMain(); return; }

                tracks.forEach(function (tr) {
                    const kind = tr.type === 'video' ? 'video' : (tr.type === 'audio' ? 'audio' : null);
                    if (!kind) return;
                    pending++;
                    mp4.setExtractionOptions(tr.id, { kind: kind }, { nbSamples: Infinity });
                });
                if (pending === 0) { currentSamples = null; drawMain(); return; }
                mp4.onSamples = function (id, user, samples) {
                    samples.forEach(function (s) {
                        sampleStore[user.kind].push({
                            t: s.dts / s.timescale,
                            dur: s.duration / s.timescale,
                            size: s.size
                        });
                    });
                    mp4.releaseUsedSamples(id, samples[samples.length - 1].number);
                    extractionDone++;
                    if (extractionDone >= pending) {
                        currentSamples = sampleStore;
                        drawMain();
                    }
                };
                mp4.start();
            };

            // 分块喂入数据
            const CHUNK = 1024 * 1024;
            let offset = 0;
            function append() {
                const end = Math.min(offset + CHUNK, uint8.byteLength);
                const buf = uint8.subarray(offset, end).buffer.slice(0);
                buf.fileStart = offset;
                mp4.appendBuffer(buf);
                offset = end;
                if (offset < uint8.byteLength) {
                    setTimeout(append, 0);
                } else {
                    mp4.flush();
                }
            }
            append();
        }

        function renderContainer(info, fileSize) {
            const dur = info.duration / info.timescale;
            const overallBps = dur > 0 ? (fileSize * 8) / dur : 0;
            const fmt = /\.mov$/i.test(currentFileName) ? 'MOV' : 'MP4';
            const rows = [
                ['mediaDuration', fmtDuration(dur)],
                ['mediaFragmented', info.fragmented ? _('mediaYes') : _('mediaNo')],
                ['mediaOverallBitrate', fmtBitrate(overallBps)]
            ];
            containerEl.innerHTML = rows.map(function (r) {
                return '<div class="kv-row"><dt>' + _(r[0]) + '</dt><dd>' + escapeHtml(String(r[1])) + '</dd></div>';
            }).join('');
        }

        function renderTracks(info) {
            const tracks = info.tracks || [];
            if (tracks.length === 0) {
                tracksEl.innerHTML = '<div class="media-empty">' + _('mediaNoTracks') + '</div>';
                return;
            }
            tracksEl.innerHTML = tracks.map(function (tr) {
                const head = '<div class="jwt-section"><div class="jwt-head' +
                    (tr.type === 'audio' ? ' audio' : '') + '">' +
                    (tr.type === 'video' ? _('mediaTrackVideo') : tr.type === 'audio' ? _('mediaTrackAudio') : tr.type) +
                    ' #' + tr.id + '</div>' +
                    '<dl class="kv">';
                const rows = [];
                rows.push(['mediaCodec', tr.codec || '—']);
                const dur = tr.duration && tr.timescale ? tr.duration / tr.timescale : 0;
                rows.push(['mediaTrackDuration', fmtDuration(dur)]);
                rows.push(['mediaBitrate', fmtBitrate(tr.bitrate || 0)]);
                rows.push(['mediaSamples', tr.nb_samples != null ? tr.nb_samples : '—']);
                if (tr.type === 'video' && tr.video) {
                    rows.push(['mediaResolution', (tr.video.width || '?') + ' × ' + (tr.video.height || '?')]);
                    const fr = (tr.nb_samples && dur) ? (tr.nb_samples / dur) : 0;
                    rows.push(['mediaFrameRate', fr ? fr.toFixed(3) + ' fps' : '—']);
                }
                if (tr.type === 'audio' && tr.audio) {
                    rows.push(['mediaSampleRate', tr.audio.sample_rate ? tr.audio.sample_rate + ' Hz' : '—']);
                    rows.push(['mediaChannels', tr.audio.channel_count != null ? tr.audio.channel_count : '—']);
                    rows.push(['mediaSampleSize', tr.audio.sample_size ? tr.audio.sample_size + ' bit' : '—']);
                }
                const body = rows.map(function (r) {
                    return '<div class="kv-row"><dt>' + _(r[0]) + '</dt><dd>' + escapeHtml(String(r[1])) + '</dd></div>';
                }).join('');
                return head + body + '</dl></div>';
            }).join('');
        }

        function aggregateBitrate(samples, windowSec) {
            if (!samples || samples.length === 0) return [];
            let maxT = 0;
            samples.forEach(function (s) { if (s.t + s.dur > maxT) maxT = s.t + s.dur; });
            if (maxT <= 0) return [];
            const segCount = Math.max(1, Math.ceil(maxT / windowSec));
            const buckets = new Array(segCount).fill(0);
            const bucketDur = new Array(segCount).fill(0);
            samples.forEach(function (s) {
                const startSeg = Math.floor(s.t / windowSec);
                const endSeg = Math.floor((s.t + s.dur) / windowSec);
                const seg = Math.min(startSeg, segCount - 1);
                buckets[seg] += s.size * 8;
                bucketDur[seg] += s.dur;
            });
            const out = [];
            for (let i = 0; i < segCount; i++) {
                const dur = bucketDur[i] || windowSec;
                out.push({
                    t: (i + 0.5) * windowSec,
                    kbps: (buckets[i] / dur) / 1000
                });
            }
            return out;
        }

        function drawChart(targetCanvas, statEls, winInput, winValEl, jsonOut) {
            const canvas = targetCanvas;
            const windowSec = parseInt(winInput.value, 10) || 2;
            if (winValEl) winValEl.textContent = windowSec;

            // HiDPI 适配：画布逻辑尺寸取自 CSS 高度，宽度取容器宽度
            const cssW = canvas.clientWidth || 760;
            const cssH = canvas.clientHeight || 300;
            const dpr = window.devicePixelRatio || 1;
            canvas.width = Math.round(cssW * dpr);
            canvas.height = Math.round(cssH * dpr);
            const ctx = canvas.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const W = cssW, H = cssH;
            ctx.clearRect(0, 0, W, H);

            const hasData = currentSamples &&
                (currentSamples.video.length > 0 || currentSamples.audio.length > 0);

            if (!hasData) {
                ctx.fillStyle = getCss('--text-3', '#888');
                ctx.font = '13px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(_('mediaChartNoData'), W / 2, H / 2);
                ctx.textAlign = 'left';
                if (statEls) { statEls.peak.textContent = statEls.avg.textContent = statEls.min.textContent = '—'; }
                if (jsonOut) jsonOut.value = '';
                return;
            }

            const segs = aggregateBitrate(currentSamples.video, windowSec);
            const segsAudio = aggregateBitrate(currentSamples.audio, windowSec);
            const all = segs.concat(segsAudio);

            // 统计条：峰值 / 平均 / 谷值（仅视频轨，更反映画质波动）
            const src = segs.length ? segs : all;
            const vals = src.map(function (s) { return s.kbps; });
            const peak = Math.max.apply(null, vals);
            const min = Math.min.apply(null, vals);
            const avg = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
            if (statEls) {
                statEls.peak.textContent = fmtBitrate(peak * 1000);
                statEls.avg.textContent = fmtBitrate(avg * 1000);
                statEls.min.textContent = fmtBitrate(min * 1000);
            }

            const maxKbps = Math.max.apply(null, all.map(function (s) { return s.kbps; }));
            const maxT = all[all.length - 1].t;
            const padL = 56, padR = 14, padT = 28, padB = 40;
            const plotW = W - padL - padR;
            const plotH = H - padT - padB;

            function xOf(t) { return padL + (maxT > 0 ? t / maxT : 0) * plotW; }
            function yOf(kbps) { return padT + plotH - (maxKbps > 0 ? kbps / maxKbps : 0) * plotH; }

            // 网格 + Y 轴刻度
            ctx.strokeStyle = getCss('--line-2', '#d3d8e0');
            ctx.fillStyle = getCss('--text-3', '#888');
            ctx.font = '11px sans-serif';
            ctx.textAlign = 'left';
            ctx.lineWidth = 1;
            const yTicks = 4;
            for (let i = 0; i <= yTicks; i++) {
                const kbps = maxKbps * i / yTicks;
                const y = yOf(kbps);
                ctx.beginPath();
                ctx.moveTo(padL, y);
                ctx.lineTo(W - padR, y);
                ctx.stroke();
                ctx.fillText(Math.round(kbps) + '', 6, y + 3);
            }
            // Y 轴单位（置于绘图区左上角，避免与刻度值重叠）
            ctx.fillStyle = getCss('--text-2', '#555');
            ctx.fillText(_('mediaChartYUnit'), padL, 14);
            // X 轴刻度
            const xTicks = 5;
            for (let i = 0; i <= xTicks; i++) {
                const t = maxT * i / xTicks;
                const x = xOf(t);
                ctx.fillText(fmtDuration(t), x - 12, H - 22);
            }
            // X 轴单位（置于绘图区右下角，与刻度值拉开间距）
            ctx.fillStyle = getCss('--text-2', '#555');
            ctx.textAlign = 'right';
            ctx.fillText(_('mediaChartXUnit'), W - padR, H - 6);
            ctx.textAlign = 'left';

            // 绘制曲线
            function plot(segArr, color) {
                if (segArr.length === 0) return;
                ctx.strokeStyle = color;
                ctx.lineWidth = 1.8;
                ctx.lineJoin = 'round';
                ctx.beginPath();
                segArr.forEach(function (s, i) {
                    const x = xOf(s.t), y = yOf(s.kbps);
                    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                });
                ctx.stroke();
                // 填充
                ctx.lineTo(xOf(segArr[segArr.length - 1].t), padT + plotH);
                ctx.lineTo(xOf(segArr[0].t), padT + plotH);
                ctx.closePath();
                ctx.globalAlpha = 0.12;
                ctx.fillStyle = color;
                ctx.fill();
                ctx.globalAlpha = 1;
            }
            plot(segs, getCss('--teal', '#2dd4bf'));
            plot(segsAudio, getCss('--amber', '#f5a623'));

            // 图例
            ctx.font = '11px sans-serif';
            ctx.fillStyle = getCss('--teal', '#2dd4bf');
            ctx.fillText('■ ' + _('mediaTrackVideo'), padL + 6, padT + 10);
            ctx.fillStyle = getCss('--amber', '#f5a623');
            ctx.fillText('■ ' + _('mediaTrackAudio'), padL + 90, padT + 10);

            // 复制数据
            if (jsonOut) {
                jsonOut.value = JSON.stringify(all.map(function (s) {
                    return { t: +s.t.toFixed(3), kbps: +s.kbps.toFixed(1) };
                }), null, 2);
            }
        }

        // 主面板画布 + 统计元素
        const mainStats = { peak: statPeak, avg: statAvg, min: statMin };
        function drawMain() {
            drawChart(canvas, mainStats, windowInput, windowVal, chartJson);
        }

        // 区间滑杆调整窗口时重绘
        windowInput.addEventListener('input', function () {
            windowVal.textContent = windowInput.value;
            if (currentSamples) drawMain();
        });

        // 主画布尺寸变化时重绘（响应式）
        if (window.ResizeObserver) {
            new ResizeObserver(function () { if (currentSamples) drawMain(); }).observe(canvas);
        }
        window.addEventListener('resize', function () {
            if (currentSamples) drawMain();
        });

        function getCss(varName, fallback) {
            const v = getComputedStyle(document.documentElement).getPropertyValue(varName);
            return (v && v.trim()) || fallback;
        }
    })();
})();
