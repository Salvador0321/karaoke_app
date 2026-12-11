// Web で expo-sqlite を動かすための設定（Expo 公式の手順どおり）
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// SQLite の本体（wasm）を読み込めるようにする
config.resolver.assetExts.push('wasm');

// SharedArrayBuffer を使えるようにするヘッダー（開発サーバー用。iPhone の Safari は credentialless に非対応なので require-corp）
config.server.enhanceMiddleware = (middleware) => {
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    middleware(req, res, next);
  };
};

module.exports = config;
