# Scenario JSON Format

## Structure

```json
{
  "title": "PR #123: ログイン画面のバリデーション改善",
  "description": "フォームバリデーションのリアルタイム表示を追加",
  "steps": [
    {
      "action": "navigate",
      "url": "/login",
      "annotation": {
        "title": "操作",
        "body": "ログイン画面に遷移します"
      }
    }
  ]
}
```

## Available Actions

| action | Required fields | Description |
|---|---|---|
| `navigate` | `url` | ページ遷移。相対パスはbase-urlに結合される |
| `click` | `selector` | 要素をクリック |
| `fill` | `selector`, `value` | フォームにテキスト入力 |
| `select` | `selector`, `value` | セレクトボックスの選択 |
| `hover` | `selector` | 要素にホバー |
| `press` | `key` | キーボード入力（"Enter", "Tab"等） |
| `scroll` | `deltaY` (opt) | マウスホイールスクロール。deltaY default: 300 |
| `scroll-to-bottom` | (opt) `steps`, `stepPx`, `stepDelay` | ページ下部までスクロール |
| `scroll-to-element` | `selector` | 要素が見えるまでスクロール |
| `wait` | `duration` (ms) | 指定時間待機 |
| `screenshot` | `duration` (ms, opt) | 現在の状態を見せる（default: 2000ms） |
| `evaluate` | `value` (JS code) | 任意のJavaScriptを実行 |

## Annotation Object

All steps support an optional `annotation`:

```json
{
  "annotation": {
    "title": "確認ポイント",
    "body": "エラーメッセージが赤色で表示されることを確認"
  },
  "annotationDuration": 3000
}
```

- `title`: 上部に青色で表示されるラベル（省略可）
- `body`: メインのアノテーションテキスト
- `annotationDuration`: アノテーション表示時間(ms)。default: 2500

## Example: Full Scenario

```json
{
  "title": "PR #45: ユーザー登録フォームの改善",
  "description": "バリデーション強化とエラー表示の改善",
  "steps": [
    {
      "action": "navigate",
      "url": "/register",
      "annotation": { "title": "画面遷移", "body": "ユーザー登録画面を開きます" }
    },
    {
      "action": "screenshot",
      "duration": 2000,
      "annotation": { "title": "確認", "body": "初期状態のフォーム表示を確認" }
    },
    {
      "action": "click",
      "selector": "#submit-btn",
      "annotation": { "title": "操作", "body": "空の状態で送信ボタンをクリック" }
    },
    {
      "action": "screenshot",
      "duration": 2500,
      "annotation": { "title": "確認ポイント", "body": "全フィールドにバリデーションエラーが表示される" }
    },
    {
      "action": "fill",
      "selector": "#email",
      "value": "test@example.com",
      "annotation": { "title": "操作", "body": "メールアドレスを入力" }
    },
    {
      "action": "fill",
      "selector": "#password",
      "value": "SecurePass123",
      "annotation": { "title": "操作", "body": "パスワードを入力" }
    },
    {
      "action": "screenshot",
      "duration": 2000,
      "annotation": { "title": "確認ポイント", "body": "入力後、バリデーションエラーが消えることを確認" }
    }
  ]
}
```