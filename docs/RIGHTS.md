# json-forge 素材與授權

起始程式、通用翻譯與工具來自本機 `webapp-kit`，保留既有 MIT 授權與署名。所有 JSON 處理、語法定位、安全自動修正、JSONPath 解析求值、TypeScript 型別推導、YAML 1.2 序列化與 RFC 4180 CSV 轉換邏輯（`engine.js`）均為本專案原創零依賴程式碼。圖示由 `tools/icons.mjs` 以純 Node.js 原創繪製，僅使用系統字型，未引入任何外部執行期套件、字型、圖片或 CDN。

TaiOne 僅作個人筆名，商標已查核過，不再重複查核。

| 內容與來源 | 權利人與授權 | 修改與散布條件 | 聲明位置及查核日期 |
| --- | --- | --- | --- |
| `engine.js`, `app.js`, `index.html`, `style.css` 原創實作 | TaiOne · MIT License | 可自由修改、商用與再散布，須保留著作權與授權聲明 | `LICENSE`、`offline.html`（2026-12-26） |
| `icons/app-180.png`, `192.png`, `512.png`（由 `tools/icons.mjs` 生成） | TaiOne · MIT License | 原創幾何 `{ · }` 標誌 | `tools/icons.mjs`（2026-12-26） |
| `locales.js` 共用基礎詞彙、`sw.js`、`download.js`、`versions.js`、`site.js`、`tools/*` | 源自 `webapp-kit` · MIT License | 保留原聲明 | `LICENSE`（2026-12-26） |

## 歷史版本

每次封存核對原版 LICENSE、第三方素材與再散布條件，保留原始署名及完整授權。歷史檔不載入統計，排除重大風險版時撤下檔案。

## 瀏覽統計（2026-12-26）

正式站以 [GoatCounter 計數端點](https://www.goatcounter.com/help/pixel) 統計連線瀏覽，固定路徑 `/json-forge/` 與標題 `json-forge`。未散布第三方統計程式。排除網址參數、操作與輸入 JSON。本機預覽、離線啟動與下載檔不啟用。見[隱私說明](https://www.goatcounter.com/help/privacy)與[使用條款](https://www.goatcounter.com/help/terms)。
