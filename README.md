# 拾語 ｜ ChatGPT 批次下載

Chrome Manifest V3 擴充功能。在 ChatGPT 對話頁一鍵下載目前對話，或從歷史清單依標題、建立日期和更新日期篩選，多選後將每篇 Markdown 打包成 ZIP。支援停止、部分成功及失敗重試。

## 安裝

1. [下載 ChatGPT-Batch.zip](https://github.com/jon888465/aiChatDownload/raw/refs/heads/main/ChatGPT-Batch.zip) 並解壓縮，或使用本專案的 `chatgpt-batch` 資料夾。
2. 開啟 `chrome://extensions`，啟用「開發人員模式」，按「載入未封裝項目」並選取含 `manifest.json` 的資料夾。
3. 登入 [ChatGPT](https://chatgpt.com/) 並重新整理頁面。按右下方「下載目前對話」匯出單篇，或按擴充功能圖示、快捷鍵 Alt+Shift+Y 開啟批次工作台。

[完整使用說明、權限與測試結果](chatgpt-batch/README.md)

本機產生檔案，僅向 ChatGPT 讀取資料。匯出目前分支的文字，不包含附件原檔。下載的 ZIP 未加密。使用 ChatGPT 網站內部介面，網站改版可能影響功能。Chromium 測試使用模擬回應，尚未驗證真實登入帳號。

## 開發

使用 Node.js 與 npm。執行 `npm ci` 後以 `npm run build` 產生可直接載入的腳本。`batch.js` 負責歷史清單和 ZIP，`current.js` 提供頁面按鈕，`chat.js` 共用讀取和 Markdown 轉換邏輯。

Linux 測試環境需安裝 Xvfb、libXtst 和 Python 3。執行 `npx playwright install chromium` 後使用 `npm test`。測試在獨立的瀏覽器設定檔運行，不需登入。
