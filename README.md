# Fret Board AI 🎸

兩個純前端音樂工具(零依賴、無 build step):

| 頁面 | 說明 |
|------|------|
| [guitar-fretboard_2.html](guitar-fretboard_2.html) | 互動吉他/中提琴指板 + Breathe 生成音樂引擎(旋律、鼓機、合成 Pad) |
| [chord-bot.html](chord-bot.html) | AI 和弦進行聊天機器人(Claude API):生成和弦進行、多種彈法播放、SVG 指法圖、YouTube 歌曲和弦分析 |

## 本機執行(Chord Bot 完整功能)

```bash
# 1. 建立 .env(不會被 commit)
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env

# 2. 啟動(零依賴,只需 Node.js)
node server.js
# → http://localhost:8742/chord-bot.html
```

`server.js` 是靜態伺服器 + Claude API proxy + YouTube oEmbed proxy。
API 金鑰只存在 `.env`,不會進到瀏覽器端。

## GitHub Pages 預覽

靜態託管沒有 proxy 時,Chord Bot 會退回「瀏覽器直連 Anthropic API」模式:
第一次對話會要求輸入你自己的 API Key(只存在你瀏覽器的 localStorage)。

## Chord Bot 功能

- 💬 用自然語言描述,Claude 生成和弦進行(回傳結構化 JSON)
- ▶️ 播放和弦進行,支援四種彈法:掃弦 / 分解和弦 / Travis 指彈 / 長音
- 🎼 播放時顯示所有和弦的 SVG 指法圖,目前小節即時高亮
- 📺 貼 YouTube 連結 → 透過 oEmbed 取得歌名 → Claude 分析該曲和弦進行
- 開放和弦優先,無開放指法時自動換算 E-form / A-form 封閉和弦

## 指板整合(CHORD AI drawer)

Fretboard App 的 header 有 **💬 CHORD AI** 按鈕,打開側邊聊天面板:

- 對話生成和弦進行後,按「▶ 在指板上演奏」直接用指板的音色引擎(含 FX chain)播放
- 播放時**按法以金色指位點即時投影在琴頸上**,隨和弦切換
- Chord Bot 頁面的進行卡片也有「🎸 到指板演奏」按鈕,一鍵把進行帶到指板 App
