# Library Listen Looseleaf

聽書書架，畫成一棟末日後還亮著燈的圖書館。網址是 <https://bigdaddy109.github.io/library-listen-looseleaf/>。

讀 Google 雲端硬碟裡名為 `Library` 的資料夾，只讀。系列資料夾的樣子是 `中文-English/listen/書名/`，旁邊可以有電子書和封面。例如 `上學不容易-Middle-School`、`手斧男孩-Hatchet`。

還沒登入時，畫面上是**示範書架**（靜音音檔）。用 Google 登入之後，換成你的 Library。打開一本書不會自己播放，會停在上次的位置，等你按播放。書架最上面的「繼續聽」按一下，就從上次的位置播放。

書架是長滿植物的大樓，每本書是一扇窗，手機一排兩扇，平板三到四扇。還沒聽的書是黃昏的房間，開始聽就亮起冷光，聽得越多越亮，聽完窗邊會開花。播放器的天空也跟著整本書的進度，從黑夜走到天亮。這道冷光只用在播放和進度。語言和登出在右上角的選單，播放方式在大播放器。

窗裡的場景在 `src/assets/library/`，每個場景三張圖：`-dusk`（還沒聽）、`-low`（剛開始）、`-full`（全亮）。哪本書用哪個場景寫在 `src/scenes.ts`。沒有自己場景的書先用通用房間 `den`。

介面可以切換繁體中文和英文。

推上 `main` 之後，GitHub Actions 的 `preview-pages` 會把網站發到上面的網址。

## Google 登入

登入用的是網頁用戶端編號（寫在 `src/drive.ts`，這不是密鑰）。電腦上的彈出視窗用的 JavaScript 來源是：

`https://bigdaddy109.github.io`

手機和本機會整頁跳去 Google 再跳回來，Authorized redirect URIs 要有這些完整網址（含路徑，結尾有斜線）：

- `https://bigdaddy109.github.io/library-listen-looseleaf/`
- `http://127.0.0.1:5173/`
- `http://localhost:5173/`

電腦也需要第一個網址，因為自動換新登入時一律整頁跳轉。

### 登入一次之後

Google 給的權杖大約一小時到期。權杖只放在記憶體，不寫進 `localStorage`。裝置上只記得帳號的 email，還有跳去 Google 時要回到哪一頁。

- **重新整理、隔天再開：** 網頁自己去 Google 換一張新的再回來（`prompt=none`），不會出現畫面，也會回到原來那一頁。
- **正在聽的時候：** 網頁不能離開，不然聲音會停。所以到期前 40 分鐘會先把這一章和後面約 4 小時的音檔存到裝置（最多 500 MB），到期後改播這一份。登出就會刪掉，一天沒用也會刪掉。
- **要再按一次登入的情況：** 瀏覽器裡的 Google 帳號登出了、這個網站的授權被取消，或 Google 要重新確認。登入後會回到剛才的地方。
- **Safari 的 7 天規則：** 在 Safari 裡用、超過 7 天沒開，Safari 會清掉網站存的東西，要再按一次登入。加到主畫面的那一份不受影響，不過它和 Safari 分開，要自己登入一次。

Google Cloud 的 OAuth 應用程式如果還在「測試中」，Google 每 7 天會要使用者重新同意一次。改成「實際運作中」就沒有這個限制。

雲端硬碟裡要有一個分享給這個帳號的資料夾，名稱正好是 `Library`，權限檢視者即可。

## 本機

```bash
npm install
npm test
npm run dev
```

登入流程的瀏覽器測試用假的 Google，跑正式版的檔案：

```bash
GITHUB_PAGES=true npm run build
npm run test:signin
```

開 `http://127.0.0.1:5173/`。

## Looseleaf

舊版筆記本紙的畫面元件（`src/components/ui`、`src/lib/ink`、`src/styles`）還留著，現在的畫面沒有用到。它們是從 [Looseleaf](https://github.com/kevintngo/looseleaf) 的 commit `4bdb647940e2fefb3cebb394f3bad25c766a27d2` 複製進來的，授權是 MIT。說明在 `vendor/looseleaf/SOURCE.md`。

書名的英文字型是 Noto Serif TC，授權在 `src/assets/fonts/noto-serif-tc-LICENSE`。
