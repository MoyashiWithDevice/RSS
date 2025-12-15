# RSS × Gemini ニュース分類ビューア

このプロジェクトは、  
複数の RSS フィードからニュースを取得し、Google Gemini API を使って  
**カテゴリ（ビジネス / ネットワーク / テクノロジー）を自動分類**し、  
Web ページ上で一覧表示・絞り込みができるアプリケーションです。

- 更新ボタンを押したときのみ RSS を再取得
- 取得結果は JSON に保存
- 通常表示時は JSON から高速に表示
- 更新中は「更新中…」を表示

---

## 前提環境

- Node.js（18 以上推奨）
- npm
- Google Gemini API Key

---

## セットアップ手順
リポジトリのクローン
```
git clone https://github.com/MoyashiWithDevice/RSS

cd RSS
```

### 1. 依存関係のインストール

```bash
npm install
```

### 2. Google Gemini API Key の設定

```bash
set GEMINI_API_KEY=your_api_key
```

### 3. アプリケーションの起動
プロジェクトのルートでサーバを起動
```bash
npx ts-node server.ts
```

ブラウザで http://127.0.0.1:3000 にアクセスしてください。


