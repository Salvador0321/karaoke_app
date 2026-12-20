// Web 版だけで使う、全ページ共通の HTML の外枠（Expo Router の決まった名前のファイル）。
// サーバー側（Node.js）で動くので、ブラウザの機能は使えない。
// ホーム画面に追加したときのアプリ名・アイコン・全画面表示の設定をここで入れる（ファイル本体は public/ にある）。
import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { ReactNode } from 'react';

import { colors } from '@/theme';

export default function Root({ children }: { children: ReactNode }) {
  // Expo が差し込む部品（JS の読み込みなど）。全部入れないとアプリが動かない
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } = useServerDocumentContext();

  return (
    <html lang="ja" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="うたなび" />
        <meta name="theme-color" content={colors.background} />
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
