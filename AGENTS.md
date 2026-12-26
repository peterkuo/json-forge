# json-forge 專案規則

此為獨立的 GitHub Pages 純靜態 Web App（**JSON 格式化與型別轉換 JSON Forge**，9 人陪審團公投榜 #019）。先讀相鄰的 `../webapp-kit/AGENTS.md` 及其共用章節。無法存取時，讀 [完整規則快照](docs/WEBAPP-RULES.md)。本專案具體例外優先。使用繁體中文（台灣）溝通。

- 每次施工先依共用開工流程檢查規範更新，再按固定順序讀本專案的 `README.md`、`docs/HANDOFF.md`、`docs/KNOWLEDGE.md`（必先讀完第一層與第二層，絕不擅改真人原話與憲法）、`docs/RIGHTS.md` 和 Git 工作區。
- 開發與驗收流程：修改 App 交付內容後，在首次預覽前執行 `node tools/prepare-preview.mjs` 確認版號與重建 `offline.html`，接著執行 `node --test tools/verify.mjs` 與無頭瀏覽器驗證。
- **新 App 首發 GH 單線解耦**：本專案目前已完成本機開發與驗收提交，後續 GitHub 建倉、推送、Pages 啟用與公開目錄投遞統一交由常駐窗口「**GH 發布員**」單線處理。

## 本專案特有規格與邊界

- **產品定位**：對標 JSONLint / JSON Crack / Quicktype 的 80/20 純淨核心——100% 本機執行美化、壓縮、鍵排序、語法錯誤定位與安全嘗試修正、互動樹狀摺疊與 JSONPath 複製、安全 JSONPath 查詢（零 `eval`/`Function`），並轉換為 TypeScript interface、YAML 1.2 與 RFC 4180 CSV。
- **隱私底線**：預設不自動將使用者貼入的 JSON 寫入 `localStorage`（僅保存工具偏好；若使用者需要才可於「？」手動開啟「記住草稿」）。零上傳、零廣告、零外部 CDN、零大型 WASM/AI 模型。
- **地區分類**：依 `languages.md` 屬於 **(C) 可泛化工具**，公開清單不加 `data-region` 標記。
- **Beta 標記**：首版為 `v001 · Beta`（`version.js` 維持純 `v001`，頁首 `#version` 顯示 `v001 · Beta`）。介面已完成繁體中文與英文雙語（另附簡中、日文核心翻譯與其餘 14 語系基礎字典），正式轉正前須補齊全 18 語系工具詞彙並通過 Persona QA 畢業考。
- **分享按鈕歸類（R053）**：本工具常處理敏感工作 JSON，分享工具網址按鈕收於「？」說明頁頂端，只複製乾淨工具網址，絕不包含輸入資料。
