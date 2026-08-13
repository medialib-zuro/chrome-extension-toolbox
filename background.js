'use strict';

const POPUP_PAGE = 'index.html';
const FULL_PAGE = 'index.html?mode=fullpage';

// 根据显示方式设置是否启用 popup
function applyDisplayMode(mode) {
    if (mode === 'page') {
        // 独立页面模式：清空 popup，使 action.onClicked 能够触发
        chrome.action.setPopup({ popup: '' }, function () {
            if (chrome.runtime.lastError) {
                console.warn('setPopup failed:', chrome.runtime.lastError);
            }
        });
    } else {
        // 弹出模式：恢复默认 popup
        chrome.action.setPopup({ popup: POPUP_PAGE }, function () {
            if (chrome.runtime.lastError) {
                console.warn('setPopup failed:', chrome.runtime.lastError);
            }
        });
    }
}

// 启动时同步一次
chrome.storage.local.get('displayMode', function (result) {
    applyDisplayMode(result.displayMode || 'popup');
});

// 监听显示方式变化，实时切换
chrome.storage.onChanged.addListener(function (changes, area) {
    if (area === 'local' && changes.displayMode) {
        applyDisplayMode(changes.displayMode.newValue || 'popup');
    }
});

// 监听工具栏图标点击（仅在独立页面模式、popup 被清空时生效）
chrome.action.onClicked.addListener(function () {
    chrome.storage.local.get('displayMode', function (result) {
        if (result.displayMode === 'page') {
            const url = chrome.runtime.getURL(FULL_PAGE);
            chrome.tabs.create({ url: url });
        }
    });
});
