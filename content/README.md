# Daily Japanese Content Schema

Content, optional images, and optional audio files live in Google Drive under `DRIVE_FOLDER_ID` and are served through `/api/index`, `/api/day/[date]`, `/api/image/[date]/[filename]`, and `/api/audio/[date]/[filename]`.

## Folder Structure (Google Drive)

```text
<DRIVE_FOLDER_ID>/
  index.json
  YYYY-MM-DD/
    day.json
    article-1.mp3       # optional audio referenced by article.audio
    article-1.jpg       # optional image referenced by article.image
```

## `index.json`

```json
{
  "days": [
    {
      "date": "2026-12-06",
      "title": "日本語タイトル",
      "translation": "中文标题",
      "topics": ["社会", "テクノロジー"]
    }
  ]
}
```

## `YYYY-MM-DD/day.json`

```json
{
  "date": "2026-12-06",
  "lang": "ja",
  "title": "日本語の号タイトル",
  "translation": "中文期号标题",
  "summary": "Optional short summary.",
  "level": "N3–N2",
  "topics": ["社会", "テクノロジー"],
  "articles": [
    {
      "id": "article-1",
      "title": "記事のタイトル",
      "translation": "文章中文标题",
      "audio": "article-1.mp3",
      "image": "article-1.jpg",
      "paragraphs": [
        { "translation": "第一段中文翻译。" }
      ],
      "sentences": [
        {
          "text": "今日は晴れています。",
          "ruby": [
            { "t": "今日", "r": "きょう" },
            { "t": "は" },
            { "t": "晴", "r": "は" },
            { "t": "れています。" }
          ],
          "paragraph": 0
        }
      ],
      "vocabulary": [
        {
          "word": "晴れる",
          "reading": "はれる",
          "meaning": "放晴"
        }
      ],
      "grammar": [
        {
          "form": "〜ている",
          "explanation": "表示动作正在进行或结果状态的持续。",
          "example": "今日は晴れています。"
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Source headline",
      "site": "NHK",
      "date": "2026-12-06",
      "href": "https://example.com"
    }
  ],
  "notes": "Optional note."
}
```

### Field Rules

- **`ruby`**: Optional array of `{ t, r? }` tokens whose `t` values concatenate strictly to `sentence.text`. When valid, tokens with `r` render as `<ruby>/<rt>` furigana; otherwise the sentence falls back cleanly to `sentence.text`.
- **`start` / `end`**: Optional timestamps in seconds from a real aligner. Never invent timings. When omitted, audio plays normally without sentence highlighting.
- **`audio` / `image`**: Filenames inside `YYYY-MM-DD/` in Drive. Never use direct Google Drive URLs.
