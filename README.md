# UTH Royale · 終極德州

**▶ Play / 開始玩：https://xgamies.github.io/uth-royale/**

[English](#english) · [繁體中文](#繁體中文)

---

## English

A 3D Ultimate Texas Hold'em table in the browser, with a coach that teaches you to play well.

> **Practice credits only.** This game does not involve real money. There are no deposits, purchases, prizes or gambling links, and the credits have no value.

- **Four modes:** Free play, Coach, Drill and Challenge
- **Win chance and EV** for every decision, worked out only from the cards you can see
- **English and 繁體中文**, switched instantly
- Your credits, stats and settings stay in your own browser

**If it feels slow:** picture quality is automatic and steps down on slower computers. You can also choose it yourself in Settings.

### Run it on your computer

You need [Node.js](https://nodejs.org) 24. In the project folder, run these one at a time:

```powershell
npm.cmd ci
```

```powershell
npm.cmd run dev
```

Then open the address it shows, usually http://localhost:5173. To try the exact version that gets published, run `npm.cmd run build`, then `npm.cmd run preview`, and open the address it shows.

On Windows, `npm.cmd` avoids PowerShell's "running scripts is disabled" error. On Mac or Linux, use `npm`.

### Update the live site

1. Make sure the tests and the build pass. Fix any errors before you continue.

   ```powershell
   npm.cmd test
   ```

   ```powershell
   npm.cmd run build
   ```

2. Check the list of changed files. Make sure it has nothing private in it.

   ```powershell
   git status
   ```

3. Save and upload the changes. The first line records the time in UTC instead of your local time zone, and is needed in every new PowerShell window. In the `git commit` line, replace the text in quotes with what you changed.

   ```powershell
   $env:TZ = "UTC0"
   ```

   ```powershell
   git add -A
   ```

   ```powershell
   git commit -m "Describe what changed"
   ```

   ```powershell
   git push
   ```

GitHub then tests, builds and publishes the game. Allow a few minutes, and up to about 10 for the new version to reach everyone. Follow the progress in the repository's **Actions** tab: a green tick means it's published. If a test or the build fails, the old version stays online. If you still see the old version, press `Ctrl + F5`.

**Everything you push is public**, including older versions. Never commit passwords, tokens or personal details.

### Credits

Sources and licences for the sounds, lighting image and fonts are in [ASSETS.md](ASSETS.md).

---

## 繁體中文

可以喺瀏覽器玩嘅 3D 終極德州撲克，仲有教練教你點樣打得更好。

> **僅供練習籌碼，唔涉及真錢。** 遊戲冇存款、課金、獎品或者賭博連結，籌碼冇任何價值。

- **四個模式：** 自由玩、教練、練習、挑戰
- **每個決定都有勝率同 EV**，只會用你見到嘅牌計算
- **英文同繁體中文**可以即時切換
- 籌碼、統計同設定只會留喺你自己嘅瀏覽器

**如果覺得唔夠順：** 畫質會自動調整，部機較慢就會降低。你亦可以喺「設定」自己揀。

### 喺自己部機運行

要先安裝 [Node.js](https://nodejs.org) 24。喺專案資料夾逐個行以下指令：

```powershell
npm.cmd ci
```

```powershell
npm.cmd run dev
```

之後打開畫面顯示嘅網址，通常係 http://localhost:5173。想試同網上一樣嘅版本，可以先行 `npm.cmd run build`，再行 `npm.cmd run preview`，然後打開畫面顯示嘅網址。

喺 Windows 用 `npm.cmd`，可以避開 PowerShell「running scripts is disabled」錯誤。Mac 或 Linux 用 `npm` 就得。

### 點樣更新網站

1. 確認測試同 build 都通過。如果有錯，修正之後先繼續。

   ```powershell
   npm.cmd test
   ```

   ```powershell
   npm.cmd run build
   ```

2. 睇清楚改咗邊啲檔案，確認冇私人資料。

   ```powershell
   git status
   ```

3. 儲存並上載改動。第一行會用 UTC 記錄時間，唔會顯示你嘅時區；每次開新 PowerShell 視窗都要再行一次。`git commit` 嗰行，將引號入面嘅字換成今次改咗啲咩。

   ```powershell
   $env:TZ = "UTC0"
   ```

   ```powershell
   git add -A
   ```

   ```powershell
   git commit -m "Describe what changed"
   ```

   ```powershell
   git push
   ```

之後 GitHub 會自動測試、build 同發佈。一般要等幾分鐘，而新版本最多可能要大約 10 分鐘先會更新到所有人。你可以喺 repo 嘅 **Actions** 分頁睇進度，綠色剔號代表已經發佈。如果測試或者 build 失敗，網站會繼續用舊版本。如果仲見到舊版本，可以撳 `Ctrl + F5`。

**Push 咗嘅所有內容都會公開**，包括舊版本。千祈唔好 commit 密碼、token 或者個人資料。

### 素材來源

音效、燈光圖片同字型嘅來源同授權，都寫喺 [ASSETS.md](ASSETS.md)。
