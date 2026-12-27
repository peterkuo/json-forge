# json-forge 專案交接

> **狀態：本機已驗收提交，待 GH 發布員單線建倉與 Pages 發布**

## 目標與使用情境

- 產品：**JSON 格式化與型別轉換 JSON Forge**（9 人陪審團公投榜 #019｜工具程式與開發隱私）
- 對標：JSONLint / JSON Crack / Quicktype
- 80/20 核心：針對線上 JSON 工具擔心公司資料外洩與廣告干擾的痛點，提供 100% 本地美化／壓縮／鍵排序／語法除錯與安全自動修正、互動樹狀摺疊與複製 JSONPath、零 `eval` JSONPath 查詢，並轉換為 TypeScript interface、YAML 1.2 與 RFC 4180 CSV。
- 版號：**`v001 · Beta`**（`version.js` 維持 `const RELEASE = 'v001';`，頁首顯示 `v001 · Beta`）。

## 施工前查核與適用條件

- 查核日期：2026-12-26（依本機 `webapp-kit` 最新 `AGENTS.md`、`design.md`、`languages.md`、`legal.md`、`publishing.md`、`docs/TASTE.md` 建立）。
- 主要裝置：全裝置（桌面 `1280×800` 雙欄並排工作區、手機 `390×844` 輸入／輸出分段切換）。
- 地區分類：**(C) 可泛化工具**，公開清單不加 `data-region` 標記。
- 分享按鈕（R053）：本工具可能貼入公司敏感資料，故僅於「？」說明頁頂端放置「複製工具網址」按鈕，且永遠只複製乾淨工具網址。
- 隱私設計：預設不將使用者輸入 JSON 自動寫入 `localStorage`（僅於「？」提供預設關閉的「記住上次草稿」開關）；無任何後端、無廣告、無外部執行期 CDN、無大型 AI 模型或需 COOP/COEP 之 WASM。

## 檔案分工、資料保存、版本與快取機制

- `engine.js`：純前端零依賴 JSON 核心模組（格式化、壓縮、鍵排序、錯誤行／列定位＋備援掃描器、字串感知安全自動修正、零 `eval` JSONPath 解析與求值器、Quicktype 風格 TypeScript 推導器、YAML 1.2 序列器、RFC 4180 CSV 轉換器與預設咖啡烘豆 API 範例資料）。
- `app.js`：介面互動、同步行號欄、防抖解析、安全 DOM 樹狀檢視（`createElement` + `textContent`，單次上限 1,500 節點＋分批展開）、5 個輸出分頁、Undo 堆疊、檔案開啟／拖曳／下載、語言切換與 `hasUnsavedEdits` 更新保護。
- `locales.js`：18 語系字典完整齊備（`en`、`zh-TW` 完整雙語工具 UI，`zh-CN`、`ja` 核心詞彙翻譯，其餘 14 語系保留共用模板翻譯並以英文技術詞彙作為 Beta 備援）。
- `style.css`：低彩度暖紙感開發者美學（`#f5f3ec` 背景、`#fffef9` 表面、`#345747` 墨綠主色）、頂部安全區 `calc(env(safe-area-inset-top, 0px) + var(--top-gap))`、等寬讀數、RTL（`ar`）支援、無 `@import`/`url()`。
- `sw.js`：快取清單已納入 `./engine.js`，瀏覽器與主畫面安裝版快取隔離。
- `localStorage` 鍵名：`json-forge.language`、`json-forge.prefs`、選用關閉的 `json-forge.draft`。

## 單檔離線版、授權與素材來源

- 由 `node tools/prepare-preview.mjs` 產生 `offline.html`（內嵌 `version.js`、`locales.js`、`engine.js`、`app.js`、`style.css` 與完整 MIT `LICENSE`；保留白名單內 `#feedback` 連結）。
- 應用程式圖示 `icons/app-180.png`、`app-192.png`、`app-512.png` 由 `tools/icons.mjs` 原創繪製（純 Node PNG + 2×2 超取樣抗鋸齒 `{ · }` 幾何標誌）。
- 全案零第三方套件與外部素材，詳見 `docs/RIGHTS.md`。

## 預覽編號與 GH 發布規格（待 GH 發布員單線處理）

- **目前狀態**：**本機已驗收提交，待 GH 發布員單線建倉與 Pages 發布**（本對話嚴守 GH 單線解耦規範，未執行 `gh repo create`、未推送 GitHub、未修改 `webApps`）。
- 預計儲存庫：`peterkuo/json-forge`（公開，分支 `main`，Pages 來源為 `main` 根目錄 `/`）。
- 預計正式網址：`https://peterkuo.github.io/json-forge/`。
- `tools/directory-names.json`：18 語系當地名稱已全數填妥並通過 `validateDirectoryNames`。
- 統計：GoatCounter 已設定為 `https://taione.goatcounter.com/count`，固定路徑 `/json-forge/`、固定標題 `json-forge`，僅於正式站連線頂層頁可見時計次一次。
- 歷史版本：`history/index.json` 為首版空陣列 `[]`。

## 共用測試清單

- 已於本機 `webapp-kit` 執行 `node tools/catalog.mjs --add json-forge "JSON Forge"` 與 `--refresh` 登記 Local 清單（實際結果見收尾回報）。

## 本機預覽、測試、建置及發布指令

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

- 發布指令（由 GH 發布員單線執行）：建倉推送並啟用 Pages 後，驗收正式站並投遞 `directory-queue`。

## 已測項目與結果、實機待測項目

- **已完成自動驗收**（詳見提交前驗收結果）：
  - `node tools/prepare-preview.mjs`：`v001` 離線單檔同步完成。
  - `node --test tools/verify.mjs`：全部通過（含 18 語系檢查、離線單檔、SW 快取清單、`preview.mjs` 放行清單、孤兒控件檢查、GoatCounter 隱私隔離、歷史索引與 `JsonForgeEngine` 核心單元測試）。
  - `webapp-kit/tools/stability-lint.mjs`：無錯誤。
  - 無頭 Edge（CDP）實測：桌面 `1280×800` 與手機 `390×844` 零 `console.error` / `pageerror`、無水平溢位、核心流程（格式化／壓縮／錯誤定位＋自動修正／樹狀摺疊／JSONPath 查詢／TypeScript／YAML／CSV 切換與複製）、`de` 最長字與 `ar` RTL 不爆版、損毀 `localStorage` 容錯重載、`file:///.../offline.html` 實開互動通過。
- **待實機與轉正前補齊項目**：
  - iPhone / iPad Safari 與 Android Chrome 實機測試「加入主畫面」名稱、安全區頂端間距、拖曳／開啟本地大檔與軟鍵盤捲動行為。
  - 正式轉正（移除 `Beta` 標記）前：補齊其餘 14 語系開發者介面詞彙翻譯，並執行 5 角色黑盒假人驗貨（Persona QA）。
  - 正式發布後由 GH 發布員核對線上 `version.js`、GoatCounter 請求與公開目錄同步。

## 已知限制與下一步

- 下一步：由「**GH 發布員**」單線排隊執行 `gh repo create peterkuo/json-forge --public`、推送 `main`、啟用 GitHub Pages（`main` `/`）、驗收正式站並投遞 `directory-queue` 收錄公開目錄。
- 大檔案（> 15 MB）可開啟但已顯示效能提示，樹狀檢視採單次 1,500 節點上限與 100 筆分批載入保護手機記憶體；若未來有超大檔需求，可評估 Web Worker 背景解析。

## GitHub 發布紀錄（GH 發布員）
- **發布時間**：2026-12-26T12:29:31.844Z
- **GitHub 儲存庫**：https://github.com/peterkuo/json-forge（Public，分支 `main`）
- **Pages 來源**：`main` 根目錄（`/`）
- **正式網址**：https://peterkuo.github.io/json-forge/
- **發布版號**：v001
- **公關佇列**：已透過 `publish-app.mjs json-forge --sync --queue` 投遞至 `webApps` 待合批收錄。

## Wave 3 CSS 回補（v002，2026-12-27）
- 補齊全域 `[hidden] { display: none !important; }`（R105），升版 `v001 -> v002` 並重建 `offline.html`。
- 驗證：`node --test tools/verify.mjs` 20/20 PASS、`stability-lint` 0 error、`stability-smoke` 8/8 PASS。
