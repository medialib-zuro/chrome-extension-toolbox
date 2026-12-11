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

    // 转义：将输入文本转为 JSON 字符串字面量（含 \" \\ \n 等转义序列）
    document.getElementById('btn-json-escape').addEventListener('click', function () {
        const input = jsonInput.value;
        if (!input) {
            jsonOutput.value = '';
            setJsonStatus(_('jsonEmptyHint'), false);
            return;
        }
        try {
            jsonOutput.value = JSON.stringify(input);
            jsonOutput.className = '';
            setJsonStatus(_('jsonValidMsg'), false);
        } catch (e) {
            jsonOutput.value = '';
            jsonOutput.className = 'error';
            setJsonStatus(_('jsonErrorPrefix') + e.message, true);
        }
    });

    // 去转义：将含转义序列的文本还原为原始内容
    document.getElementById('btn-json-unescape').addEventListener('click', function () {
        const input = jsonInput.value.trim();
        if (!input) {
            jsonOutput.value = '';
            setJsonStatus(_('jsonEmptyHint'), false);
            return;
        }
        let restored = null;
        // 情况 1：输入本身是带引号的 JSON 字符串字面量，如 "{\"a\":1}"
        if (input.charAt(0) === '"' && input.charAt(input.length - 1) === '"') {
            try {
                const parsed = JSON.parse(input);
                if (typeof parsed === 'string') restored = parsed;
            } catch (e) { /* 继续尝试情况 2 */ }
        }
        // 情况 2：输入是不带外层引号的转义内容，如 {\"a\":1}，补上引号再解析
        if (restored === null) {
            try {
                const wrapped = input
                    .replace(/\\?\r?\n/g, '\\n')
                    .replace(/\\?\t/g, '\\t')
                    .replace(/\\?"/g, '\\"');
                const parsed = JSON.parse('"' + wrapped + '"');
                if (typeof parsed === 'string') restored = parsed;
            } catch (e) { /* 保持 null */ }
        }
        if (restored === null) {
            jsonOutput.value = '';
            jsonOutput.className = 'error';
            setJsonStatus(_('jsonUnescapeFailed'), true);
            return;
        }
        jsonOutput.value = restored;
        jsonOutput.className = '';
        setJsonStatus(_('jsonValidMsg'), false);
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
        const b64Input = document.getElementById('media-b64-input');
        const b64Btn = document.getElementById('media-b64-parse');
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
        const progressEl = document.getElementById('media-progress');
        const progressFill = document.getElementById('media-progress-fill');
        const progressText = document.getElementById('media-progress-text');
        if (!fileInput) return;

        let currentSamples = null; // 方案 C：{ video:{size,dur,bucketSec}[], audio:{...} } 或 null
        let currentFileName = '';
        let currentBoxTree = null; // 顶层 box 数组（已剔除 mdat）
        let currentDuration = 0;   // 真实媒体时长（秒），用于曲线 X 轴归一化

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
        if (b64Btn) {
            b64Btn.addEventListener('click', handleBase64);
            if (b64Input) {
                b64Input.addEventListener('keydown', function (e) {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') handleBase64();
                });
                // 粘贴即解析：先放行系统默认粘贴（setTimeout 0），再触发
                b64Input.addEventListener('paste', function () {
                    setTimeout(handleBase64, 0);
                });
            }
        }

        function showProgress(ratio, label) {
            if (!progressEl) return;
            progressEl.hidden = false;
            const pct = Math.max(0, Math.min(1, ratio)) * 100;
            progressFill.style.width = pct.toFixed(1) + '%';
            progressText.textContent = label;
        }

        function hideProgress() {
            if (!progressEl) return;
            progressEl.hidden = true;
            progressFill.style.width = '0%';
            progressText.textContent = '';
        }

        function renderMeta(name, size, type) {
            metaEl.innerHTML =
                '<div class="kv-row"><dt>' + _('mediaFileName') + '</dt><dd>' + escapeHtml(name) + '</dd></div>' +
                '<div class="kv-row"><dt>' + _('mediaFileSize') + '</dt><dd>' + fmtSize(size) + '</dd></div>' +
                '<div class="kv-row"><dt>' + _('mediaFileType') + '</dt><dd>' + (type || '—') + '</dd></div>';
            metaEl.style.display = 'block';
        }

        function decodeBase64(raw) {
            let s = String(raw).trim();
            let mime = '';
            let name = 'base64.mp4';
            const m = /^data:([^;,]+)?(?:;base64)?,([\s\S]*)$/i.exec(s);
            if (m) {
                mime = m[1] || '';
                s = m[2];
                const ext = (mime.split('/')[1] || '').toLowerCase();
                if (/^(mp4|mov|m4v|m4a|m4s)$/.test(ext)) name = 'base64.' + ext;
                else if (ext === 'quicktime') name = 'base64.mov';
            }
            s = s.replace(/\s+/g, '');
            const bin = atob(s);
            const len = bin.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
            return { bytes: bytes, mime: mime || null, name: name };
        }

        function resetMediaView() {
            metaEl.innerHTML = '';
            containerEl.innerHTML = '';
            tracksEl.innerHTML = '';
            currentSamples = null;
            hideProgress();
        }

        function handleBase64() {
            const raw = b64Input ? b64Input.value : '';
            if (!raw || !raw.trim()) {
                showError(_('mediaBase64Empty'));
                return;
            }
            resetMediaView();
            try {
                showProgress(0.3, _('mediaProgressParsing'));
                const dec = decodeBase64(raw);
                currentFileName = dec.name;
                renderMeta(dec.name, dec.bytes.byteLength, dec.mime);
                parseBuffer(dec.bytes, function () { hideProgress(); });
            } catch (e) {
                hideProgress();
                showError(_('mediaBase64Invalid') + (e && e.message ? e.message : e));
            }
        }

        function handleFile(file) {
            resetMediaView();
            currentFileName = file.name || '';

            const name = currentFileName;
            if (!SUPPORTED.test(name) && file.type !== 'video/mp4' && file.type !== 'video/quicktime') {
                showError(_('mediaUnsupported'));
                return;
            }

            renderMeta(name, file.size, file.type);

            // 优先使用流式读取，避免一次性把整份文件读入内存（方案 B）
            if (file.stream && typeof file.stream === 'function') {
                streamParse(file);
            } else {
                const reader = new FileReader();
                reader.onload = function () {
                    try {
                        showProgress(1, _('mediaProgressParsing'));
                        parseBuffer(new Uint8Array(reader.result), function () { hideProgress(); });
                    } catch (err) {
                        hideProgress();
                        showError(_('mediaParseError') + err.message);
                    }
                };
                reader.onerror = function () { hideProgress(); showError(_('mediaParseError') + 'read failed'); };
                reader.readAsArrayBuffer(file);
            }
        }

        // 流式分块读取并边读边喂给同一个 MP4Box 实例（方案 B：不一次性读入整份文件）
        function streamParse(file) {
            const reader = file.stream().getReader();
            const CHUNK = 4 * 1024 * 1024;
            let offset = 0;            // 整文件累计读取字节数（= 全局 fileStart）
            let buffer = new Uint8Array(CHUNK);
            let bufLen = 0;
            let cancelled = false;
            let finished = false;

            // 单一 mp4 实例：流式读取的所有块都必须喂给同一个实例
            const made = createMp4(file.size, function () { hideProgress(); }, function () { cancelled = true; });
            const mp4 = made.mp4;
            const markDone = made.markDone;
            const SMALL = 1024 * 1024;

            function feedToParser(slice, start) {
                const total = slice.byteLength;
                let off = 0;
                function append() {
                    if (cancelled) return;
                    const end = Math.min(off + SMALL, total);
                    const buf = slice.subarray(off, end).slice().buffer;
                    buf.fileStart = start + off;
                    mp4.appendBuffer(buf);
                    off = end;
                    if (off < total) {
                        setTimeout(append, 0);
                    } else if (start + total >= file.size) {
                        // 最后一块：flush 后所有 onSamples 已同步处理，统一收尾
                        mp4.flush();
                        markDone();
                    }
                }
                append();
            }

            function flushBuffer(onDone) {
                if (bufLen === 0) { if (onDone) onDone(); return; }
                const start = offset - bufLen;
                const slice = buffer.subarray(0, bufLen);
                buffer = new Uint8Array(CHUNK);
                bufLen = 0;
                feedToParser(slice, start);
                if (onDone) onDone();
            }

            function pump() {
                reader.read().then(function (res) {
                    if (cancelled || finished) return;
                    if (res.done) {
                        // 收尾：把剩余缓冲作为最后一块喂入（feedToParser 内会 flush 并 markDone）
                        flushBuffer();
                        return;
                    }
                    const chunk = res.value;
                    offset += chunk.length;
                    showProgress(offset / file.size, _('mediaProgressReading') + ' ' + fmtSize(offset) + ' / ' + fmtSize(file.size));
                    if (bufLen + chunk.length > buffer.length) flushBuffer();
                    buffer.set(chunk, bufLen);
                    bufLen += chunk.length;
                    if (bufLen === buffer.length) flushBuffer();
                    pump();
                }).catch(function (err) {
                    if (cancelled || finished) return;
                    finished = true;
                    hideProgress();
                    showError(_('mediaParseError') + (err && err.message ? err.message : 'stream read failed'));
                });
            }
            pump();
        }

        function escapeHtml(s) {
            return String(s).replace(/[&<>"']/g, function (c) {
                return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
            });
        }

        // 创建并配置 MP4Box 实例
        // 内存控制：保留 mdat（createFile() 默认），但用 nbSamples:1000 分批回调 +
        //   onSamples 内 releaseUsedSamples 即时释放，使峰值内存仅取决于单批 sample 数。
        //   （注意：createFile(false) 会 discardMdatData，导致 getSample 取不到 mdat 字节，
        //    onSamples 永不触发 → 无曲线，故不能用。）
        // 方案 C：onSamples 阶段按 1s 细粒度桶聚合，仅保留聚合桶而非每帧对象；
        //   动态扩容 + 记录真实最大下标，确保短视频/异常时间基下曲线也能覆盖到末尾。
        // 统一的防抖重绘：聚合桶可能被 onSamples 在 markDone 之后才填充（MP4Box 在
        // start() 后会对后续 appendBuffer/flush 异步触发 onSamples），故 MarkDone 时
        // 可能尚未拿到数据。用 rAF 防抖，让“晚到”的 sample 也能被绘制出来。
        // 采用“尾沿防抖”：onSamples 在 markDone 后会跨多个 setTimeout 微任务分批到达，
        // 每批都触发一次会造成大量重复重绘。这里用定时器尾沿合并——只要还陆续有新数据
        // 到达，就不断重置计时，直到数据停止 60ms 后才真正重绘一次。
        let drawTimer = null;
        function scheduleDraw() {
            if (drawTimer) clearTimeout(drawTimer);
            drawTimer = setTimeout(function () {
                drawTimer = null;
                if (currentSamples) drawMain();
            }, 60);
        }

        function createMp4(fileSize, onFinish, onError) {
            const mp4 = MP4Box.createFile();
            let finished = false;
            const BUCKET_SEC = 1; // 聚合桶粒度（秒）
            const agg = { video: null, audio: null };
            let maxIdxSeen = 0;   // 实际聚合到的最大桶下标（不依赖 info.duration 估算）

            function finish() {
                if (finished) return;
                finished = true;
                if (onFinish) onFinish();
            }

            mp4.onError = function (e) {
                showError(_('mediaParseError') + e);
                if (onError) onError();
                finish();
            };

            mp4.onReady = function (info) {
                const fileDuration = (info.isFragmented && info.fragment_duration != null ? info.fragment_duration : info.duration) / info.timescale;
                currentDuration = fileDuration; // 真实时长，供曲线 X 轴归一化使用
                renderContainer(info, fileDuration, fileSize);
                renderTracks(info);

                // 捕获 box 树（mdat 作为叶节点显示，仅展示大小/偏移，不展开）
                currentBoxTree = (mp4.boxes || []).filter(function (b) { return b && b.type; });
                renderBoxTreeWithExpanded([]);

                // 统一用动态扩容 + 记录真实最大下标，确保曲线覆盖到实际数据末尾。
                const init = Math.ceil((fileDuration > 0 ? fileDuration : 0) / BUCKET_SEC) + 2;
                agg.video = makeBuckets(init);
                agg.audio = makeBuckets(init);

                function makeBuckets(n) {
                    return { size: new Float64Array(n), dur: new Float64Array(n), bucketSec: BUCKET_SEC, cap: n };
                }
                function ensureCap(arr, idx) {
                    if (idx < arr.cap) return;
                    let n = arr.cap;
                    while (n <= idx) n *= 2;
                    const ns = new Float64Array(n), nd = new Float64Array(n);
                    ns.set(arr.size); nd.set(arr.dur);
                    arr.size = ns; arr.dur = nd; arr.cap = n;
                }

                // 逐轨提取 sample 用于精确码率曲线
                const tracks = info.tracks || [];
                const totalTracks = tracks.length;
                if (totalTracks === 0) { currentSamples = null; return; }

                tracks.forEach(function (tr) {
                    const kind = tr.type === 'video' ? 'video' : (tr.type === 'audio' ? 'audio' : null);
                    if (!kind) return;
                    // 分批回调，配合 releaseUsedSamples 控制内存峰值
                    mp4.setExtractionOptions(tr.id, { kind: kind }, { nbSamples: 1000 });
                });
                mp4.onSamples = function (id, user, samples) {
                    const arr = agg[user.kind];
                    if (!arr) return;
                    samples.forEach(function (s) {
                        const tSec = s.dts / s.timescale;
                        let idx = Math.floor(tSec / BUCKET_SEC);
                        if (idx < 0) idx = 0;
                        ensureCap(arr, idx);
                        if (idx > maxIdxSeen) maxIdxSeen = idx;
                        arr.size[idx] += s.size * 8;                       // 累计比特数
                        arr.dur[idx] += s.duration / s.timescale;          // 累计秒数
                    });
                    mp4.releaseUsedSamples(id, samples[samples.length - 1].number);
                    // 若 markDone 已先执行（数据晚到），触发尾沿防抖重绘
                    if (finished) scheduleDraw();
                };
                // 进入提取阶段（onSamples 会在 appendBuffer/flush 时同步回调）
                showProgress(1, _('mediaProgressParsing'));
                mp4.start();
            };

            // 外部在 mp4.flush() 返回后调用：此时所有 onSamples 已同步处理完毕
            function markDone() {
                // 注意：nbSamples:1000 让 onSamples 在 flush() 之后仍会异步分批回调，
                // markDone 此刻若按 maxIdxSeen 截断会过早（只到前几批）。
                // 故此处不做截断——agg 数组由 ensureCap 动态扩容，最终数据在
                // 所有 onSamples 落地后已是完整的；drawChart 自行按“最后非空桶”收尾。
                currentSamples = agg;
                scheduleDraw();   // 尾沿防抖重绘，兼容 onSamples 晚于 markDone 的情况
                finish();
            }

            return { mp4: mp4, markDone: markDone };
        }

        // 非流式回退：整块读入后一次性喂给单个 MP4Box 实例
        function parseBuffer(uint8, onFinish) {
            if (typeof MP4Box === 'undefined') {
                showError(_('mediaLibMissing'));
                if (onFinish) onFinish();
                return;
            }
            const fileSize = uint8.byteLength;
            const made = createMp4(fileSize, onFinish);
            const mp4 = made.mp4;
            const markDone = made.markDone;
            const CHUNK = 1024 * 1024;
            const total = uint8.byteLength;
            let offset = 0;
            function append() {
                const end = Math.min(offset + CHUNK, total);
                const buf = uint8.subarray(offset, end).slice().buffer;
                buf.fileStart = offset;
                mp4.appendBuffer(buf);
                offset = end;
                if (offset < total) {
                    setTimeout(append, 0);
                } else {
                    mp4.flush();
                    // 所有 onSamples 已同步处理完毕，统一收尾
                    markDone();
                }
            }
            append();
        }

        function renderContainer(info, fileDuration, fileSize) {
            const fragmented = info.isFragmented;
            const overallBps = fileDuration > 0 ? (fileSize * 8) / fileDuration : 0;
            const fmt = /\.mov$/i.test(currentFileName) ? 'MOV' : 'MP4';
            const rows = [
                ['mediaDuration', fmtDuration(fileDuration)],
                ['mediaFragmented', fragmented ? _('mediaYes') : _('mediaNo')],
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
                const dur = (info.isFragmented && info.fragment_duration != null && info.timescale)
                    ? info.fragment_duration / info.timescale
                    : (tr.duration && tr.timescale ? tr.duration / tr.timescale : 0);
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

        // 方案 C：由 1s 细粒度聚合桶按 windowSec 合并出码率曲线（拖动滑杆时仅做轻量合并）
        function hasBucketData(arr) {
            if (!arr || !arr.size) return false;
            for (let i = 0; i < arr.size.length; i++) {
                if (arr.size[i] !== 0 || arr.dur[i] !== 0) return true;
            }
            return false;
        }

        // 最后非空桶下标：排除 ensureCap 翻倍扩容留下的尾部空桶，
        // 同时避免末端/谷值被空桶的 0 污染。
        function lastDataIdx(arr) {
            if (!arr || !arr.size) return -1;
            let last = -1;
            for (let i = 0; i < arr.size.length; i++) {
                if (arr.size[i] !== 0 || arr.dur[i] !== 0) last = i;
            }
            return last;
        }

        // t 真实秒数在 drawChart 中按 currentDuration 归一化映射。
        function aggregateFromBuckets(arr, windowSec) {
            if (!arr || !arr.size || arr.size.length === 0) return [];
            const step = Math.max(1, Math.round(windowSec / arr.bucketSec));
            const last = lastDataIdx(arr); // 仅聚合到末有效桶，丢弃扩容尾随空桶
            if (last < 0) return [];
            const out = [];
            for (let i = 0; i <= last; i += step) {
                let bits = 0, dur = 0;
                const end = Math.min(i + step, last + 1);
                for (let j = i; j < end; j++) { bits += arr.size[j]; dur += arr.dur[j]; }
                // 纯空桶（无该轨数据）直接跳过：不生成零值点，末端自然收尾、
                // 谷值不被空桶污染。
                if (bits === 0 && dur === 0) continue;
                const t = i + step / 2; // ordinal 桶序号（未乘 bucketSec）
                // 有比特但累计时长≈0（舍入或单帧）时，用整 step 时长兜底，
                // 最多压到平均码率，避免被错误算成 0。
                const d = dur > 0 ? dur : step * arr.bucketSec;
                out.push({ t: t, kbps: (bits / d) / 1000 });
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
                ((currentSamples.video && currentSamples.video.size && hasBucketData(currentSamples.video)) ||
                 (currentSamples.audio && currentSamples.audio.size && hasBucketData(currentSamples.audio)));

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

            const segs = aggregateFromBuckets(currentSamples.video, windowSec);
            const segsAudio = aggregateFromBuckets(currentSamples.audio, windowSec);

            // 末有效数据桶序号：取最后非空桶（排除 ensureCap 翻倍留下的尾部空桶），
            // 作为归一化基准，避免 X 轴被无效空桶拉伸。
            function lastDataT(arr) {
                const last = lastDataIdx(arr);
                return last >= 0 ? last + 1 : 0; // +1 与 aggregateFromBuckets 的 ordinal 对齐
            }

            // 统计条：峰值 / 平均 / 谷值（仅视频轨，更反映画质波动）
            const src = segs.length ? segs : segsAudio;
            const vals = src.map(function (s) { return s.kbps; });
            const peak = Math.max.apply(null, vals);
            const min = Math.min.apply(null, vals);
            const avg = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
            if (statEls) {
                statEls.peak.textContent = fmtBitrate(peak * 1000);
                statEls.avg.textContent = fmtBitrate(avg * 1000);
                statEls.min.textContent = fmtBitrate(min * 1000);
            }

            const maxKbps = Math.max(
                segs.length ? Math.max.apply(null, segs.map(function (s) { return s.kbps; })) : 0,
                segsAudio.length ? Math.max.apply(null, segsAudio.map(function (s) { return s.kbps; })) : 0
            );

            // 每条轨按各自桶序号 / 各自末桶序号 归一化到 [0, axisDur]，消除轨间尺度差。
            const axisDur = currentDuration > 0 ? currentDuration
                : (Math.max(
                    lastDataT(currentSamples.video),
                    lastDataT(currentSamples.audio)
                ) * (currentSamples.video.bucketSec || 1));
            const vLast = lastDataT(currentSamples.video);
            const aLast = lastDataT(currentSamples.audio);
            function normT(t, last) { return axisDur * (last > 0 ? t / last : 0); }
            const padL = 56, padR = 14, padT = 28, padB = 40;
            const plotW = W - padL - padR;
            const plotH = H - padT - padB;

            // 把某轨的点序列映射到统一 X 轴（秒），用于绘制
            function project(segsArr, last) {
                return segsArr.map(function (s) { return { t: normT(s.t, last), kbps: s.kbps }; });
            }
            const vPts = project(segs, vLast);
            const aPts = project(segsAudio, aLast);
            function xOf(tSec) { return padL + (axisDur > 0 ? tSec / axisDur : 0) * plotW; }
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
            // X 轴刻度（按统一真实时长 axisDur 显示）
            // 边界保护：标签居中绘制，夹取时按各标签实际宽度内缩半个宽度，
            // 保证整段文字（含右半边）都落在绘图区 [padL, W - padR] 内，不被边界裁切。
            const xTicks = 5;
            const xMin = padL, xMax = W - padR;
            ctx.textAlign = 'center';
            for (let i = 0; i <= xTicks; i++) {
                const tSec = axisDur * i / xTicks;
                const label = fmtDuration(tSec);
                const half = ctx.measureText(label).width / 2;
                const x = Math.min(xMax - half, Math.max(xMin + half, xOf(tSec)));
                ctx.fillText(label, x, H - 22);
            }
            ctx.textAlign = 'left';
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
            plot(vPts, getCss('--teal', '#2dd4bf'));
            plot(aPts, getCss('--amber', '#f5a623'));

            // 图例
            ctx.font = '11px sans-serif';
            ctx.fillStyle = getCss('--teal', '#2dd4bf');
            ctx.fillText('■ ' + _('mediaTrackVideo'), padL + 6, padT + 10);
            ctx.fillStyle = getCss('--amber', '#f5a623');
            ctx.fillText('■ ' + _('mediaTrackAudio'), padL + 90, padT + 10);

            // 复制数据（t 输出为统一时间轴秒数）
            if (jsonOut) {
                const dump = vPts.concat(aPts).map(function (s) {
                    return { t: +s.t.toFixed(3), kbps: +s.kbps.toFixed(1) };
                });
                jsonOut.value = JSON.stringify(dump, null, 2);
            }
        }

        // ===================== MP4 Box 结构面板 =====================
        const boxTreeEl = document.getElementById('media-box-tree');
        const boxDetailEl = document.getElementById('media-box-detail');
        const boxFilterEl = document.getElementById('media-box-filter');
        let boxFilterText = '';

        // 字节偏移统一格式化为 @0xXXXXXXXX（32 位，左侧补零）
        function hexOffset(n) {
            if (n == null) return '@0x?';
            return '@0x' + (n >>> 0).toString(16).toUpperCase().padStart(8, '0');
        }

        // 常见 box 的深度字段映射；未列出的 box 回退为基础三要素
        function boxFields(box) {
            const out = [];
            const t = box.type;
            if (t === 'ftyp') {
                out.push(['major_brand', box.major_brand || '—']);
                out.push(['minor_version', box.minor_version != null ? box.minor_version : '—']);
                out.push(['compatible_brands', (box.compatible_brands || []).join(', ') || '—']);
            } else if (t === 'mvhd') {
                out.push(['version', box.version != null ? box.version : '—']);
                out.push(['timescale', box.timescale != null ? box.timescale : '—']);
                out.push(['duration', box.duration != null ? box.duration + ' (' + fmtDuration((box.duration || 0) / (box.timescale || 1)) + ')' : '—']);
                if (box.rate != null) out.push(['rate', (box.rate / 65536).toFixed(2)]);
                if (box.volume != null) out.push(['volume', (box.volume / 256).toFixed(2)]);
            } else if (t === 'mdhd') {
                out.push(['timescale', box.timescale != null ? box.timescale : '—']);
                out.push(['duration', box.duration != null ? box.duration + ' (' + fmtDuration((box.duration || 0) / (box.timescale || 1)) + ')' : '—']);
                out.push(['language', box.language != null ? box.language : '—']);
            } else if (t === 'tkhd') {
                out.push(['track_id', box.track_id != null ? box.track_id : '—']);
                out.push(['duration', box.duration != null ? box.duration : '—']);
                out.push(['layer', box.layer != null ? box.layer : '—']);
                out.push(['alternate_group', box.alternate_group != null ? box.alternate_group : '—']);
                if (box.width != null) out.push(['width', (box.width / 65536).toFixed(2) + ' px']);
                if (box.height != null) out.push(['height', (box.height / 65536).toFixed(2) + ' px']);
            } else if (t === 'hdlr') {
                out.push(['handler', box.handler || '—']);
                out.push(['name', box.name || '—']);
            } else if (t === 'stsd') {
                const ents = box.entries || [];
                out.push(['entry_count', ents.length]);
                ents.forEach(function (e, i) {
                    let s = e.type;
                    if (e.width) s += ' ' + e.width + 'x' + e.height;
                    if (e.channel_count) s += ' ch=' + e.channel_count;
                    if (e.samplerate) s += ' ' + (e.samplerate / 1).toFixed(0) + ' Hz';
                    out.push(['entry[' + i + ']', s]);
                });
            } else if (t === 'stts') {
                out.push(['entry_count', (box.sample_counts || []).length]);
                if (box.sample_counts && box.sample_deltas) {
                    let total = 0;
                    for (let i = 0; i < box.sample_counts.length; i++) total += box.sample_counts[i] * box.sample_deltas[i];
                    out.push(['total_samples', total]);
                    out.push(['first_delta', box.sample_deltas[0]]);
                }
            } else if (t === 'stsc') {
                out.push(['entry_count', (box.first_chunk || []).length]);
                if (box.first_chunk) {
                    for (let i = 0; i < Math.min(box.first_chunk.length, 3); i++) {
                        out.push(['chunk[' + i + ']', 'first=' + box.first_chunk[i] + ' samples/chunk=' + (box.samples_per_chunk[i] || '—') + ' desc=' + (box.sample_description_index[i] || '—')]);
                    }
                }
            } else if (t === 'stsz' || t === 'stsz2') {
                out.push(['sample_size', box.sample_size != null ? box.sample_size : '—']);
                out.push(['sample_count', box.sample_count != null ? box.sample_count : '—']);
            } else if (t === 'stco' || t === 'co64') {
                out.push(['entry_count', (box.chunk_offsets || []).length]);
                if (box.chunk_offsets && box.chunk_offsets.length) {
                    out.push(['first_offset', hexOffset(box.chunk_offsets[0])]);
                }
            } else if (t === 'elst') {
                out.push(['entry_count', (box.entries || []).length]);
                (box.entries || []).slice(0, 3).forEach(function (e, i) {
                    out.push(['entry[' + i + ']', 'dur=' + e.segment_duration + ' media_time=' + e.media_time]);
                });
            } else if (t === 'dref') {
                out.push(['entry_count', (box.entries || []).length]);
                (box.entries || []).forEach(function (e, i) { out.push(['entry[' + i + ']', e.type]); });
            } else if (t === 'vmhd') {
                out.push(['graphicsmode', box.graphicsmode != null ? box.graphicsmode : '—']);
                if (box.opcolor) out.push(['opcolor', box.opcolor.join(', ')]);
            } else if (t === 'smhd') {
                if (box.balance != null) out.push(['balance', (box.balance / 256).toFixed(2)]);
            } else if (t === 'mehd') {
                out.push(['fragment_duration', box.fragment_duration != null ? box.fragment_duration : '—']);
            } else if (t === 'tfhd') {
                out.push(['track_id', box.track_id != null ? box.track_id : '—']);
                if (box.default_sample_duration) out.push(['default_sample_duration', box.default_sample_duration]);
                if (box.default_sample_size) out.push(['default_sample_size', box.default_sample_size]);
                if (box.default_sample_description_index) out.push(['default_sample_description_index', box.default_sample_description_index]);
            } else if (t === 'trex') {
                out.push(['track_id', box.track_id != null ? box.track_id : '—']);
                out.push(['default_sample_duration', box.default_sample_duration]);
                out.push(['default_sample_size', box.default_sample_size]);
                out.push(['default_sample_flags', '0x' + (box.default_sample_flags != null ? box.default_sample_flags.toString(16) : '?')]);
            } else if (t === 'trun') {
                out.push(['sample_count', box.sample_count != null ? box.sample_count : '—']);
                if (box.data_offset != null) out.push(['data_offset', box.data_offset]);
                if (box.sample_duration && box.sample_duration.length) out.push(['first_sample_duration', box.sample_duration[0]]);
                if (box.sample_size && box.sample_size.length) out.push(['first_sample_size', box.sample_size[0]]);
            } else if (t === 'mfhd') {
                if (box.sequence_number != null) out.push(['sequence_number', box.sequence_number]);
            } else if (t === 'tfdt') {
                if (box.fragment_duration != null) out.push(['fragment_duration', box.fragment_duration]);
            } else if (t === 'avc1' || t === 'avc3' || t === 'hvc1' || t === 'hev1' || t === 'av01' || t === 'vp09' || t === 'vvc1') {
                if (box.width != null) out.push(['width', box.width + ' px']);
                if (box.height != null) out.push(['height', box.height + ' px']);
            } else if (t === 'mp4a' || t === 'ac-3' || t === 'ec-3' || t === 'Opus') {
                if (box.channel_count != null) out.push(['channel_count', box.channel_count]);
                if (box.samplesize != null) out.push(['samplesize', box.samplesize + ' bit']);
                if (box.samplerate != null) out.push(['samplerate', Math.round(box.samplerate) + ' Hz']);
            }
            if (out.length === 0) return null; // 走基础回退
            return out;
        }

        function boxToRows(box, depth, expandedSet) {
            const rows = [];
            const hasChildren = box.boxes && box.boxes.length;
            const id = 'box-' + depth + '-' + (box.start != null ? box.start : Math.random());
            const expanded = expandedSet.has(id);
            const typeCls = hasChildren ? ' box-node' : ' box-leaf';
            const rowCls = 'media-box-row' + typeCls + (expanded ? ' is-open' : '');
            rows.push(
                '<div class="' + rowCls + '" data-box-path="' + escapeHtml(id) + '" style="padding-left:' + (depth * 16 + 8) + 'px">' +
                (hasChildren
                    ? '<span class="media-box-toggle">' + (expanded ? '▾' : '▸') + '</span>'
                    : '<span class="media-box-dot">·</span>') +
                '<span class="media-box-type">' + escapeHtml(box.type) + '</span>' +
                '<span class="media-box-size">' + box.size + ' B</span>' +
                '<span class="media-box-offset">' + hexOffset(box.start) + '</span>' +
                '</div>'
            );
            if (hasChildren && expanded) {
                box.boxes.forEach(function (child) {
                    rows.push.apply(rows, boxToRows(child, depth + 1, expandedSet));
                });
            }
            return rows;
        }

        // 根据 path（depth-start）找到原始 box 对象以显示详情
        function findBoxByPath(path) {
            if (!currentBoxTree) return null;
            // path 形如 box-<depth>-<start>
            const m = /^box-(\d+)-(\d+)$/.exec(path);
            if (!m) return null;
            const targetDepth = +m[1];
            const targetStart = +m[2];
            let found = null;
            (function walk(list, depth) {
                list.forEach(function (b) {
                    if (found) return;
                    if (depth === targetDepth && b.start === targetStart) { found = b; return; }
                    if (b.boxes && b.boxes.length) walk(b.boxes, depth + 1);
                });
            })(currentBoxTree, 0);
            return found;
        }

        // 递归匹配：自身匹配 或 任一后代匹配
        function boxMatches(box, filter) {
            if ((box.type || '').toLowerCase().indexOf(filter) !== -1) return true;
            if (box.boxes && box.boxes.length) {
                return box.boxes.some(function (c) { return boxMatches(c, filter); });
            }
            return false;
        }

        function renderBoxTreeWithExpanded(expandedArr) {
            const expandedSet = new Set(expandedArr);
            // 初始渲染（未展开任何项）时默认展开第一层；之后由用户展开/收起状态决定
            if (expandedArr.length === 0) {
                currentBoxTree.forEach(function (b) { expandedSet.add('box-0-' + (b.start != null ? b.start : Math.random())); });
                // 将初始展开状态写回，使后续切换可在此基础叠加
                boxTreeEl.setAttribute('data-expanded', Array.from(expandedSet).join(','));
            }
            const filter = boxFilterText.trim().toLowerCase();
            let boxes = currentBoxTree;
            if (filter) {
                boxes = currentBoxTree.filter(function (b) { return boxMatches(b, filter); });
            }
            let html = '';
            boxes.forEach(function (b) { html += boxToRows(b, 0, expandedSet).join(''); });
            boxTreeEl.innerHTML = html || '<div class="media-box-empty">' + _('mediaBoxEmpty') + '</div>';
            bindBoxRowsWithDetail();
            // 重新选中上次选中
            if (lastSelectedPath) {
                const sel = boxTreeEl.querySelector('[data-box-path="' + cssEscape(lastSelectedPath) + '"]');
                if (sel) sel.classList.add('is-selected');
            }
        }

        let lastSelectedPath = null;
        function bindBoxRowsWithDetail() {
            const rows = boxTreeEl.querySelectorAll('.media-box-row');
            rows.forEach(function (row) {
                const isNode = row.classList.contains('box-node');
                row.addEventListener('click', function (e) {
                    e.stopPropagation();
                    if (isNode) {
                        const path = row.getAttribute('data-box-path');
                        const set = (boxTreeEl.getAttribute('data-expanded') || '').split(',').filter(Boolean);
                        const idx = set.indexOf(path);
                        if (idx === -1) set.push(path); else set.splice(idx, 1);
                        boxTreeEl.setAttribute('data-expanded', set.join(','));
                        renderBoxTreeWithExpanded(set);
                        return;
                    }
                    rows.forEach(function (r) { r.classList.remove('is-selected'); });
                    row.classList.add('is-selected');
                    lastSelectedPath = row.getAttribute('data-box-path');
                    showBoxDetail(lastSelectedPath);
                });
            });
        }

        function showBoxDetail(path) {
            if (!boxDetailEl) return;
            const box = findBoxByPath(path);
            if (!box) { boxDetailEl.innerHTML = ''; return; }
            const deep = boxFields(box);
            let rows;
            if (deep) {
                rows = deep;
            } else {
                rows = [
                    ['type', box.type],
                    ['size', box.size + ' B'],
                    ['offset', hexOffset(box.start)]
                ];
                if (box.boxes && box.boxes.length) rows.push(['child_count', box.boxes.length]);
            }
            let html = '<div class="media-box-detail-head">' + escapeHtml(box.type) + '</div><dl class="kv media-box-kv">';
            rows.forEach(function (r) {
                html += '<div class="kv-row"><dt>' + escapeHtml(String(r[0])) + '</dt><dd>' + escapeHtml(String(r[1])) + '</dd></div>';
            });
            html += '</dl>';
            boxDetailEl.innerHTML = html;
        }

        if (boxFilterEl) {
            boxFilterEl.addEventListener('input', function () {
                boxFilterText = boxFilterEl.value || '';
                const expandedArr = (boxTreeEl.getAttribute('data-expanded') || '').split(',').filter(Boolean);
                renderBoxTreeWithExpanded(expandedArr);
            });
        }

        function cssEscape(s) {
            return String(s).replace(/["\\]/g, '\\$&');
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