# カロメイト · Calomate

食べたものを、検索・バーコード・栄養成分表示から記録できる食事管理アプリです。入力結果は必ず確認してから記録します。

- [機能紹介](https://hiroshun99.github.io/calomate-showcase/)
- [稼働版](https://shokucho.vercel.app/)
- [バーコード対応と確認手順](docs/barcode-japan-malaysia.md) · [成分表OCRの使い方](docs/nutrition-label-ocr.md)

## ソースで確認できること

| 機能 | 主な実装 |
| --- | --- |
| 食事の記録と可視化 | React / TypeScript。カロリー、PFC、体重の推移を表示 |
| バーコード | 端末側のZXingでJAN/EAN/UPCを読み取り、Open Food Factsを商品番号で照会。欠損時は手入力 |
| 成分表OCR | Tesseractのワーカーが写真をブラウザ内で処理。複数列は確認して選択し、空欄にだけ反映 |
| 認証・記録 | ローカル専用のBetter AuthとPGlite。認証した利用者ごとに記録を分離 |
| Java分析 | Spring Bootで期間別の集計を実装。署名付きリクエスト、未記録日、別アカウント分離をテスト |

**このリポジトリは、バーコードとOCRを搭載した版をもとにした公開スナップショットです。** 稼働環境の設定・履歴・記録は取り込んでいません。本番ではJavaの分析サーバーに未接続です。この公開版には実商品データ一式、外部AI、任意URLの読み込みや追加認証サービスは含めていません。組み込みの食品データは動作例の架空値です。

## ローカルで動かす

Node.js 24 / npm が必要です。

~~~bash
npm ci
npm run dev
~~~

ブラウザで **http://127.0.0.1:8080** を開き、架空のメールアドレス（例：demo@example.invalid）と使い捨てのパスワードで登録し、「サンプルを入れる」を選択します。データとセッションはプロセスを止めると消えます。実際の認証情報や食事データは使用せず、インターネットに公開して起動しないでください。

バーコード照会は公開データベースにつながるときだけ成功します。OCRはローカル処理で、撮影画像をAPIへ送信しません。読み取り用アセットは npm の固定依存から生成します。端末への初回転送は言語により約7〜9 MBです。

## テスト

~~~bash
npm test
npm run typecheck
npm run build
~~~

Java 21 と Maven があれば、フロントエンドや実データとは独立してテストできます。

~~~bash
mvn -f backend/pom.xml test
mvn -f backend/pom.xml package
npx playwright install chromium
npm run test:analysis
~~~

分析のブラウザテストは一時的なH2、使い捨ての署名鍵、架空の2利用者を作成し、終了時に片付けます。テスト中はローカルの8080/8090番ポートが必要です。

## ライセンスと出典

この公開リポジトリにアプリ全体の再利用ライセンスは指定していません。第三者ライブラリやデータの条件は [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md) を参照してください。
