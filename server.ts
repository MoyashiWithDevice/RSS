const express = require('express');
const fs = require('fs').promises;
const path = require('path');
const { generateNews } = require('./rss.ts');

const app = express();
const PORT = 3000;
const JSON_PATH = path.resolve(process.cwd(), 'topics.json');

app.use(express.static('public'));

app.get('/api/news', async (req: any, res: any) => {
    try {
        const refresh = req.query.refresh === '1';

        if (refresh) {
            // ★ 更新ボタンが押された場合のみ
            const news = await generateNews();
            return (res as any).json(news);
        }

        // ★ 通常時は既存 JSON を返す
        const json = await fs.readFile(JSON_PATH, 'utf-8');
        (res as any).json(JSON.parse(json));
    } catch (e) {
        console.error(e);
        (res as any).status(500).json({ error: 'failed to load news' });
    }
});

app.listen(PORT, () => {
    console.log(`http://localhost:${PORT}`);
});
