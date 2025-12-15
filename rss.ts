// rss-gemini-tagger.ts
// 使い方:
//   1) `npm install @google/genai rss-parser dotenv`
//   2) 環境変数に GEMINI_API_KEY を設定 (または .env に設定)
//   3) `npx ts-node rss-gemini-tagger.ts https://example.com/feed.xml output.json`
const { GoogleGenAI } = require('@google/genai');
const Parser: any = require('rss-parser');
const fs = require('fs').promises;
const path = require('path');
const process = require('process');
const dotenv = require('dotenv');

type RssItem = {
  title?: string;
  link?: string;
  pubDate?: string;
  content?: string;
  contentSnippet?: string;
  summary?: string;
  [key: string]: unknown;
};

dotenv.config();

const GEMINI_API_KEY: string | undefined = process.env.GEMINI_API_KEY;
if (!GEMINI_API_KEY) {
  console.error('環境変数 GEMINI_API_KEY を設定してください。');
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
const parser = new Parser();

async function fetchRss(url: string): Promise<RssItem[]> {
  try {
    const feed = await parser.parseURL(url);
    return (feed.items || []) as RssItem[];
  } catch (e) {
    console.error(`RSS の取得に失敗しました: ${url}`, e);
    return [];
  }
}

// Gemini に渡すプロンプトを作る
function buildPromptForItem(item: RssItem) {
  // タイトル、説明、リンク、公開日などを含めて送る
  const title = item.title ?? '';
  const description = item.contentSnippet ?? item.content ?? item.summary ?? '';
  const link = item.link ?? '';
  const pubDate = item.pubDate ?? '';

  // モデルに"厳密な JSON のみを返す"よう指示する
  // 返却する JSON スキーマ:
  // { "tags": ["tag1","tag2"], "primary": "主要カテゴリ" }
  const prompt = `あなたはニュース記事のカテゴリ分類器です。次のニュースのタイトルと要約を読み、適切なカテゴリタグを最大5個まで、日本語で短い語（例: 政治, 経済, テクノロジー, スポーツ, エンタメ, 健康, 社会, 国際, 地域, 生活）で返してください。

入力:
タイトル: ${title}
要約: ${description}
リンク: ${link}
公開日: ${pubDate}

出力は**厳密に**以下の JSON 形式だけを返してください（他の説明や余計な文字は一切含めないでください）:
{
  "tags": ["タグ1", "タグ2"],
  "primary": "主要カテゴリ（tags の中の1つ、存在しない場合は空文字）"
}

注意事項:
- タグは短く、日本語で単語または短いフレーズ（最大2語）にしてください。
- もしカテゴリが特定できない場合は、"その他" をタグとして1つだけ返してください。
`;

  return prompt;
}

// Gemini に投げて JSON を返してもらう
async function askGeminiForTags(prompt: string) {
  try {
    const res = await ai.models.generateContent({
      model: 'gemini-2.5-flash-lite', // 利用可能なモデル名に合わせて変更
      contents: prompt,
      // 追加の generationConfig を渡す場合はここに入れる（SDK の将来バージョンで対応）
    });

    // SDK のレスポンスからテキストを取り出す
    const text =
      (res as any)?.text ??
      (res as any)?.response?.text() ??
      '';

    // 返り値が厳密JSONでないケースに備えて、JSON 部分を抽出して parse する
    const jsonTextMatch = (text as string).match(/\{[\s\S]*\}/);
    const jsonText = jsonTextMatch ? jsonTextMatch[0] : text;

    try {
      const parsed = JSON.parse(jsonText);
      // 正常な形式か簡単に検査
      if (parsed && Array.isArray(parsed.tags)) {
        return parsed as { tags: string[]; primary?: string; };
      }
    } catch (e) {
      // JSON 解析失敗 -> フォールバック: 単純に改行で区切ってタグを抽出
      const lines = (text as string).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      // 簡易抽出: 1行目にカンマ区切りのタグがある想定
      const fallback = { tags: [] as string[], primary: '' };
      const firstLine = lines[0];
      if (firstLine) {
        const maybe = firstLine
          .replace(/^Tags?:/i, '')
          .split(/[,、\s]+/)
          .slice(0, 5)
          .filter(Boolean);
        fallback.tags = maybe;
        fallback.primary = maybe[0] ?? '';
      }
      return fallback;
    }

    // ここに到達するのは珍しいが念のため
    return { tags: [], primary: '' };
  } catch (e) {
    console.error('Gemini API エラー:', e);
    return { tags: [], primary: '' };
  }
}

// ★ 追加：外部から呼び出す関数
async function generateNews(outFile = 'topics.json') {
  const rssUrls = [
    "https://rss.itmedia.co.jp/rss/2.0/tt_virtualization.xml",
    "https://wp.techtarget.itmedia.co.jp/newsparts/tt/1.0/m15.xml",
    "https://gigazine.net/news/rss_2.0/"
  ];

  type OutputItem = {
    title: string;
    link: string;
    pubDate: string;
    description: string;
    tags: string[];
    primary: string;
  };

  const results: OutputItem[] = [];
  const seenLinks = new Set<string>();

  for (const rssUrl of rssUrls) {
    const items = await fetchRss(rssUrl);

    for (const item of items.slice(0, 4)) {
      const link = item.link ?? '';
      if (!link || seenLinks.has(link)) continue;
      seenLinks.add(link);

      const prompt = buildPromptForItem(item);
      const tagsObj = await askGeminiForTags(prompt);

      const rawDate =
        typeof item.isoDate === 'string'
          ? item.isoDate
          : typeof item.pubDate === 'string'
            ? item.pubDate
            : typeof item['dc:date'] === 'string'
              ? item['dc:date']
              : '';

      let pubDate = '';
      if (rawDate) {
        const d = new Date(rawDate);
        pubDate = !isNaN(d.getTime())
          ? d.toISOString().replace(/\.\d{3}Z$/, '')
          : rawDate;
      }

      results.push({
        title: item.title ?? '',
        link,
        pubDate,
        description: item.contentSnippet ?? item.content ?? item.summary ?? '',
        tags: Array.isArray(tagsObj.tags) ? tagsObj.tags : [],
        primary:
          typeof tagsObj.primary === 'string' && tagsObj.primary
            ? tagsObj.primary
            : (tagsObj.tags?.[0] ?? ''),
      });

      await new Promise(r => setTimeout(r, 300));
    }
  }

  const outPath = path.resolve(process.cwd(), outFile);
  await fs.writeFile(outPath, JSON.stringify(results, null, 2), 'utf-8');
  return results;
}

// CLI 実行用（残してOK）
if (require.main === module) {
  generateNews().catch(e => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = {
  generateNews,
};
