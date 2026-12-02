# 禪堂對坐｜百則公案人機問答

一個結合 **100 則禪宗經典公案**、**持續靜心伴音** 與 **Vercel + Gemini AI 後端代理** 的自然人機對談網頁。  
訪客打開網頁**完全不需要填寫 API Key**，就能直接瀏覽全卷百則公案，並在有設定 Vercel 環境變數時直接與真正的 Gemini 老禪師深入對話；若僅在本地雙擊開啟或未設定環境變數，亦會自動無縫切換為內建百則公案本地語意引擎。

---

## 核心特色

1. **訪客零門檻・後端安全代理 Gemini AI**
   - 透過 Vercel Serverless Function（`api/chat.js`）安全呼叫 Google Gemini API，`GEMINI_API_KEY` 只存在你的 Vercel 後台環境變數中，絕不暴露在瀏覽器端。
   - 內建單 IP 限流保護（每 10 分鐘最多 30 次對話）與字數上限防刷。
2. **三款持續靜心背景伴音（預設開啟）**
   - 採用 Web Audio API 物理合成，點擊頁面任意處即柔順淡入：
     - **🏔️ 山寺古琴・空靈五聲**（預設）
     - **🌧️ 禪院聽雨・遠磬**
     - **🌲 松風清磬・木魚**
   - 亦可隨時點擊左側 **「🔔 輕敲引磬」**、**「🪵 叩擊木魚」** 或調整伴音音量。
3. **《問道錄》百則公案藏全卷開放調閱**
   - 收錄 100 則真實禪宗公案（出自《無門關》《碧巖錄》《五燈會元》《六祖壇經》《臨濟錄》等），支援主題標籤篩選、關鍵字搜尋與點擊「請教此公案」。
4. **手機友善操作體驗**
   - 適配 iOS Safari / Android Chrome，防止自動放大、發話列置底且送出後不搶跳虛擬鍵盤。

---

## 如何部署至 Vercel 並啟用真 AI

1. 將 `zen-koan-master` 資料夾推送至 GitHub Repository。
2. 登入 [Vercel](https://vercel.com/) → **Add New… → Project** → 匯入你的 GitHub Repository。
   - **Framework Preset**：維持 `Other`（Build Command 與 Output Directory 保持空白預設）。
   - **Root Directory**：若整個上層資料夾上傳，請點 `Edit` 選擇 `zen-koan-master`。
3. 點擊專案上方 **Settings → Environment Variables**，新增：
   - Name: `GEMINI_API_KEY`
   - Value: 你的 Google AI Studio API Key
   - （選填）Name: `GEMINI_MODEL`，Value: `gemini-3.5-flash-lite`
4. 回到 **Deployments** 點選最新部署旁的 **Redeploy**，即可讓所有訪客免填 Key 直接與 Gemini 老禪師對談！
