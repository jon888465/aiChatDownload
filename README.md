# 拾語 ｜ ChatGPT 下載與唯讀檢視器 1.2.2

Chrome Manifest V3 擴充功能。下載單篇 Markdown，或依日期多選歷史對話並打包 ZIP。用獨立分頁離線閱讀、搜尋全文及定位訊息，原始檔案不會被改寫。

## 安裝與使用

1. 解壓縮 [ChatGPT-Batch.zip](./ChatGPT-Batch.zip)，或直接使用本專案的 [chatgpt-batch](./chatgpt-batch) 資料夾。
2. 在 Chrome 開啟 `chrome://extensions`，啟用「開發人員模式」，按「載入未封裝項目」並選取含 `manifest.json` 的資料夾。升級時請在原位置更新，按擴充功能的重新載入按鈕並重新整理 ChatGPT。
3. 在 [ChatGPT](https://chatgpt.com/) 按「下載目前對話」匯出單篇，或按工具列圖示、Alt+Shift+Y 開啟批次工作台。
4. 工作台右上角開啟「唯讀檢視器與全文搜尋」。也能在其他網站直接點拾語圖示。可匯入多個 Markdown、ZIP 或整個資料夾，閱讀圖片、程式碼、表格、Mermaid 與數學式。
5. 在側欄搜尋所有已載入的標題與訊息，可搭配建立日、更新日、訊息時間。點選命中項目即可跳到對應訊息。

1.2.2 支援不含宣告的 DIL 版面、重複網格、選項、滑桿、靜態 SVG 圖表與 CodeBlock 程式碼。直接重新載入擴充功能並重開檢視器即可閱讀舊檔。未啟用保存時請重新匯入，同一篇不必重新下載。

預設只在檢視器分頁處理檔案。可自行啟用未加密的本機保存及新下載自動收錄。舊檔缺少的時間或圖片無法回推。下載使用 ChatGPT 網站內部介面，改版可能影響功能。測試使用 Chromium 和模擬的 ChatGPT 回應，尚未驗證實際登入帳號。

[完整操作、權限、匯入上限及測試說明](chatgpt-batch/README.md)

## 開發

使用 Node.js 22 以上與 npm。執行 `npm ci`、`npm run build` 產生腳本與本機資源，`npm run pack:extension` 重建安裝 ZIP。Linux 測試需 Xvfb、libXtst 和 Python 3。執行 `npx playwright install chromium` 後執行 `npm test`。

- `chat.js`、`batch.js`、`current.js` 負責擷取與匯出。
- `viewer.js`、`parse.js`、`render.js`、`diagram.js`、`playground.js` 負責閱讀、搜尋及離線排版。
- `archive.js` 檢查及解壓匯入檔案。`library.js`、`worker.js` 處理自願啟用的本機保存與新下載收錄。
