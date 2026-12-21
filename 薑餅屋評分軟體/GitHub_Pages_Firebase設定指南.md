# GitHub Pages ＋ Firebase 免費跨手機即時同步設定指南

只要 3 個步驟，就能把薑餅屋評分系統放上 **GitHub Pages**，而且所有學生手機、評審平板、大螢幕後台與「獨立成績揭曉系統」都能**永久免費、即時同步更新**！

---

## 步驟一：建立免費 Firebase Realtime Database（約 1 分鐘）

1. 用 Google 帳號登入 [Firebase 控制台](https://console.firebase.google.com/)。
2. 點擊 **「建立專案」**（名稱隨意，例如 `gingerbread-contest`，Google Analytics 可關閉）。
3. 進到專案後，左側選單點 **「建構 (Build)」→「Realtime Database」→「建立資料庫」**。
4. 位置選 **新加坡 (`asia-southeast1`)**，安全性規則選 **「以測試模式啟動」**（讓比賽期間所有手機都能讀寫）。
5. 建立完成後，複製畫面上方的資料庫網址，格式類似：
   ```text
   https://gingerbread-contest-xxxxx-default-rtdb.asia-southeast1.firebasedatabase.app
   ```

---

## 步驟二：把網址貼進 `app.js`（所有人打開網址即自動同步）

打開 `app.js` 第 8 行，把剛才複製的網址貼進雙引號中並存檔：

```js
const FIREBASE_DB_URL = "https://您的專案名稱-default-rtdb.asia-southeast1.firebasedatabase.app";
```

> **不想改程式碼也可以**：直接推送到 GitHub Pages 後，進「📊 教師後台與排行」（密碼 `teacher888`）展開 **「☁️ GitHub Pages 跨手機即時同步設定」**，貼上網址點 **「連線並儲存」**，再按 **「📋 複製手機分享網址」** 傳給大家即可！

---

## 步驟三：用 GitHub Desktop 推送到 `gingerbread-ai-lab`

1. 在 GitHub Desktop 點 **`Show in Explorer`** 開啟 `gingerbread-ai-lab` 資料夾。
2. 複製這 **4 個檔案** 貼入（若原本已有其他網站，可放進子資料夾例如 `scoring/`）：
   - `index.html`
   - `styles.css`
   - `app.js`
   - `manifest.webmanifest`
3. 回到 GitHub Desktop，填寫 Summary → 點 **`Commit to main`** → 點 **`Push origin`**。
4. 到 GitHub 網頁的 **`Settings` > `Pages`**，Branch 選 `main` 按 `Save`，約 1 分鐘即可取得永久免費公開網址！

---

## 小提醒：AI 美感評分在 GitHub Pages 的使用
- 在 GitHub Pages 上若要使用最精準的「雲端 Gemini AI 視覺評審」，請到 [Google AI Studio](https://aistudio.google.com/apikey) 免費取得一組 Gemini API Key，在網頁「✨ AI 美感評分」頁籤下方展開 **「⚙️ 進階選項」** 貼上即可使用（不填則使用本地視覺演算法）。
